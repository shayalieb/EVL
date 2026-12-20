import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { uid } from '../lib/storage';
import { getBookingTotal, computeDurationHours as computeDurationHoursUtil } from '../lib/pricingTiers';
import { statusBucket } from '../lib/inquiryStatusBucket';
import { formatEventDate, formatCurrency } from '../lib/format';
import { queryContractors, getContractor, getContractors, createContractor as createContractorApi, updateContractorApi, deleteContractorApi } from '../lib/contractors';
import { queryClients, getClient, createClient as createClientApi, updateClientApi, deleteClientApi } from '../lib/clients';
import { queryBookings, getBooking, createBooking as createBookingApi, updateBookingApi } from '../lib/bookings';
import { queryEvents, getEvent, createEvent as createEventApi, updateEventApi } from '../lib/events';
import { queryVenues, getVenue, createVenue as createVenueApi, updateVenueApi, deleteVenueApi } from '../lib/venues';
import { getAllOfferings, createOffering as createOfferingApi, updateOfferingApi, deleteOfferingApi } from '../lib/offerings';
import { getAllContractorGroups, createContractorGroup as createContractorGroupApi, updateContractorGroupApi, deleteContractorGroupApi } from '../lib/contractorGroups';
import { getAllSetListLibraryItems, createSetListLibraryItem, updateSetListLibraryItemApi, deleteSetListLibraryItemApi } from '../lib/setListLibrary';
import { getAllRunOfShowLibraryItems, createRunOfShowLibraryItem, updateRunOfShowLibraryItemApi, deleteRunOfShowLibraryItemApi } from '../lib/runOfShowLibrary';
import { getAllStagePlotLibraryItems, saveEventStagePlotToLibrary, createStagePlotLibraryItem, renameStagePlotLibraryItem as renameStagePlotLibraryItemApi, deleteStagePlotLibraryItemApi } from '../lib/stagePlotLibrary';
import { dispositionInfo } from '../lib/bookingDisposition';

function statusLabel(statuses, id) {
  return statuses?.find((s) => s.id === id)?.label || id || '(none)';
}

function contractorName(contractors, id) {
  const c = contractors?.find((c) => c.id === id);
  if (!c) return id;
  return [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email || id;
}

// Curated set of fields worth an explicit "what changed" history entry —
// deliberately NOT every field on Event/Booking, since logging every
// keystroke-level edit (notes text, minor toggles, etc.) would bury the
// changes someone actually wants to audit. See HistoryModal.jsx.
function diffEventFields(before, after, eventStatuses) {
  const changes = [];
  if ((before.name || '') !== (after.name || '')) {
    changes.push({ label: 'Name', from: before.name || '(none)', to: after.name || '(none)' });
  }
  if ((before.eventDate || '') !== (after.eventDate || '')) {
    changes.push({ label: 'Date', from: before.eventDate ? formatEventDate(before.eventDate) : '(none)', to: after.eventDate ? formatEventDate(after.eventDate) : '(none)' });
  }
  const beforeVenue = before.venue?.name || '';
  const afterVenue = after.venue?.name || '';
  if (beforeVenue !== afterVenue) {
    changes.push({ label: 'Venue', from: beforeVenue || '(none)', to: afterVenue || '(none)' });
  }
  if ((before.eventStatus || '') !== (after.eventStatus || '')) {
    changes.push({ label: 'Status', from: statusLabel(eventStatuses, before.eventStatus), to: statusLabel(eventStatuses, after.eventStatus) });
  }
  return changes;
}

// Contractor assignment (event.contractorBookings) is tracked as an
// add/remove event per contractor rather than a "from/to" pair — unlike the
// scalar fields above, it's a list, so "changed" means membership changed,
// not that a single value replaced another.
function diffContractorAssignments(before, after, contractors) {
  const beforeIds = new Set((before.contractorBookings || []).map((b) => b.contractorId));
  const afterIds = new Set((after.contractorBookings || []).map((b) => b.contractorId));
  const changes = [];
  for (const id of afterIds) {
    if (!beforeIds.has(id)) changes.push({ label: 'Contractor added', to: contractorName(contractors, id) });
  }
  for (const id of beforeIds) {
    if (!afterIds.has(id)) changes.push({ label: 'Contractor removed', to: contractorName(contractors, id) });
  }
  return changes;
}

function diffBookingFields(before, after, bookingStatuses) {
  const changes = [];
  if ((before.bookingStatus || '') !== (after.bookingStatus || '')) {
    changes.push({
      label: 'Disposition',
      from: dispositionInfo(before.bookingStatus, bookingStatuses).label,
      to: dispositionInfo(after.bookingStatus, bookingStatuses).label,
    });
  }
  const beforeDeposit = Number(before.depositAmount) || 0;
  const afterDeposit = Number(after.depositAmount) || 0;
  if (beforeDeposit !== afterDeposit) {
    changes.push({ label: 'Deposit', from: formatCurrency(beforeDeposit), to: formatCurrency(afterDeposit) });
  }
  return changes;
}

const DataContext = createContext(null);

const LIST_FIELDS = {
  contractorTypes: 'contractorTypes',
  eventTypes: 'eventTypes',
  eventStatuses: 'eventStatuses',
  inquiryStatuses: 'inquiryStatuses',
  bookingStatuses: 'bookingStatuses',
  emailTemplates: 'emailTemplates',
  proposalTemplates: 'proposalTemplates',
  contractTemplates: 'contractTemplates',
};

export function DataProvider({ children }) {
  const { currentUser, updateCurrentUser } = useAuth();

  const patchList = useCallback((field, nextList) => {
    updateCurrentUser({ [field]: nextList });
  }, [updateCurrentUser]);

  // Contractors are cached on demand. Search results and the small sets of
  // ids referenced by the current record are merged here; the full account
  // roster is never downloaded as an application prerequisite.
  const [contractors, setContractors] = useState([]);
  useEffect(() => {
    setContractors([]);
  }, [currentUser?.accountId]);

  // Same real-table-not-blob treatment as contractors above — see
  // server/prisma/schema.prisma's Client model comment.
  const [clients, setClients] = useState([]);
  useEffect(() => {
    setClients([]);
  }, [currentUser?.accountId]);

  const [venues, setVenues] = useState([]);
  const venueSavePromises = useRef(new Map());
  useEffect(() => {
    setVenues([]);
    venueSavePromises.current.clear();
  }, [currentUser?.accountId]);

  const [offerings, setOfferings] = useState([]);
  const [contractorGroups, setContractorGroups] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setOfferings([]);
    setContractorGroups([]);
    if (!currentUser?.accountId) return undefined;
    setCatalogLoading(true);
    Promise.all([getAllOfferings(), getAllContractorGroups()])
      .then(([nextOfferings, nextGroups]) => {
        if (!cancelled) {
          setOfferings(nextOfferings);
          setContractorGroups(nextGroups);
        }
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setCatalogLoading(false); });
    return () => { cancelled = true; };
  }, [currentUser?.accountId]);

  const [setListLibrary, setSetListLibrary] = useState([]);
  const [setListLibraryLoading, setSetListLibraryLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const legacyItems = currentUser?.setListLibrary || [];
    setSetListLibrary(legacyItems);
    if (!currentUser?.accountId) return undefined;
    setSetListLibraryLoading(true);
    getAllSetListLibraryItems()
      .then((items) => {
        if (!cancelled) setSetListLibrary(items.length || !legacyItems.length ? items : legacyItems);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setSetListLibraryLoading(false); });
    return () => { cancelled = true; };
    // Legacy items are a rollout-only fallback captured at account load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.accountId]);

  const [runOfShowLibrary, setRunOfShowLibrary] = useState([]);
  const [runOfShowLibraryLoading, setRunOfShowLibraryLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (!currentUser?.accountId) { setRunOfShowLibrary([]); return undefined; }
    setRunOfShowLibraryLoading(true);
    getAllRunOfShowLibraryItems()
      .then((items) => { if (!cancelled) setRunOfShowLibrary(items); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setRunOfShowLibraryLoading(false); });
    return () => { cancelled = true; };
  }, [currentUser?.accountId]);

  const [stagePlotLibrary, setStagePlotLibrary] = useState([]);
  const [stagePlotLibraryLoading, setStagePlotLibraryLoading] = useState(false);
  useEffect(() => { setStagePlotLibrary([]); }, [currentUser?.accountId]);
  const refreshStagePlotLibrary = useCallback(async (search = '') => {
    if (!currentUser?.accountId) return [];
    setStagePlotLibraryLoading(true);
    try {
      const items = await getAllStagePlotLibraryItems(search);
      setStagePlotLibrary(items);
      return items;
    } finally {
      setStagePlotLibraryLoading(false);
    }
  }, [currentUser?.accountId]);

  // Same real-table-not-blob treatment as contractors/clients above — see
  // server/prisma/schema.prisma's Booking/Event model comments. Bookings and
  // Events are the two most actively-edited record types in the app
  // (autosave, proposals, contracts, invoices, RSVP, stage plots, floor
  // plans, set lists all hang off them), so this is the biggest
  // write-amplification win of the graduation-out-of-the-blob series.
  const [bookings, setBookings] = useState([]);
  useEffect(() => {
    setBookings([]);
  }, [currentUser?.accountId]);

  const [events, setEvents] = useState([]);
  useEffect(() => {
    setEvents([]);
  }, [currentUser?.accountId]);

  const mergeCachedRecord = useCallback((setter, record) => {
    setter((previous) => previous.some((item) => item.id === record.id)
      ? previous.map((item) => (item.id === record.id ? record : item))
      : [...previous, record]);
    return record;
  }, []);

  const searchClients = useCallback(async (search = '') => {
    const result = await queryClients({ page: 1, pageSize: 20, search, sort: 'updatedAt', direction: 'desc' });
    result.items.forEach((record) => mergeCachedRecord(setClients, record));
    return result.items;
  }, [mergeCachedRecord]);

  const loadClient = useCallback(async (id) => {
    const cached = clients.find((record) => record.id === id);
    return cached || mergeCachedRecord(setClients, await getClient(id));
  }, [clients, mergeCachedRecord]);

  const searchContractors = useCallback(async (search = '') => {
    const result = await queryContractors({ page: 1, pageSize: 20, search, sort: 'updatedAt', direction: 'desc' });
    result.items.forEach((record) => mergeCachedRecord(setContractors, record));
    return result.items;
  }, [mergeCachedRecord]);

  const loadContractor = useCallback(async (id) => {
    const cached = contractors.find((record) => record.id === id);
    return cached || mergeCachedRecord(setContractors, await getContractor(id));
  }, [contractors, mergeCachedRecord]);

  const searchVenues = useCallback(async (search = '') => {
    const result = await queryVenues({ page: 1, pageSize: 20, search, sort: 'updatedAt', direction: 'desc' });
    result.items.forEach((record) => mergeCachedRecord(setVenues, record));
    return result.items;
  }, [mergeCachedRecord]);

  const loadVenue = useCallback(async (id) => {
    const cached = venues.find((record) => record.id === id);
    return cached || mergeCachedRecord(setVenues, await getVenue(id));
  }, [venues, mergeCachedRecord]);

  const loadContractors = useCallback(async (ids = []) => {
    const cachedIds = new Set(contractors.map((record) => record.id));
    const missingIds = [...new Set(ids.filter(Boolean))].filter((id) => !cachedIds.has(id));
    if (!missingIds.length) return contractors.filter((record) => ids.includes(record.id));
    const records = await getContractors(missingIds);
    records.forEach((record) => mergeCachedRecord(setContractors, record));
    return records;
  }, [contractors, mergeCachedRecord]);

  const searchEvents = useCallback(async (search = '') => {
    const result = await queryEvents({ page: 1, pageSize: 20, search, sort: 'updatedAt', direction: 'desc' });
    result.items.forEach((record) => mergeCachedRecord(setEvents, record));
    return result.items;
  }, [mergeCachedRecord]);

  const loadEvent = useCallback(async (id) => {
    // Search results use the lightweight list shape; detail/edit screens
    // must always replace that cache entry with the complete record.
    return mergeCachedRecord(setEvents, await getEvent(id));
  }, [mergeCachedRecord]);

  const searchBookings = useCallback(async (search = '') => {
    const result = await queryBookings({ page: 1, pageSize: 20, search, sort: 'updatedAt', direction: 'desc' });
    result.items.forEach((record) => mergeCachedRecord(setBookings, record));
    return result.items;
  }, [mergeCachedRecord]);

  const loadBooking = useCallback(async (id) => {
    return mergeCachedRecord(setBookings, await getBooking(id));
  }, [mergeCachedRecord]);

  // System-generated create/edit/delete trail for Bookings and Events
  // (record.history) — who did what, when. Separate from Booking's own
  // free-text "Activity Log" notes field, an older, unrelated feature.
  const historyEntry = useCallback((type, changes) => ({
    id: uid('hist'),
    at: new Date().toISOString(),
    type,
    actorEmail: currentUser?.email || null,
    actorName: currentUser ? ([currentUser.firstName, currentUser.lastName].filter(Boolean).join(' ') || currentUser.email) : null,
    ...(changes?.length ? { changes } : {}),
  }), [currentUser]);

  // ---- Venues ----
  // Deliberately denormalized — Booking/Event each keep their own copied
  // venue object (see BookingFormPage's emptyVenue), not a live venueId
  // reference. This list is just a reusable "address book" the venue
  // picker (VenueCombobox) reads from and ensureVenueSaved below writes
  // to; editing or deleting a saved venue here never touches past
  // bookings/events, since they hold their own frozen copy. Defined ahead
  // of Contractors/Clients/Bookings/Events below — their delete handlers
  // reference updateBooking/updateEvent, so those (and everything they in
  // turn depend on, like ensureVenueSaved) have to exist first: a
  // useCallback dependency array is a plain array literal evaluated
  // immediately at render time, so referencing a later `const` before its
  // declaration throws (temporal dead zone), not just a stale-closure risk.
  const addVenue = useCallback(async (venue) => {
    const record = await createVenueApi({ id: uid('ven'), ...venue });
    mergeCachedRecord(setVenues, record);
    return record;
  }, [mergeCachedRecord]);

  const updateVenue = useCallback(async (id, patch) => {
    const record = await updateVenueApi(id, patch);
    mergeCachedRecord(setVenues, record);
    return record;
  }, [mergeCachedRecord]);

  const deleteVenue = useCallback(async (id) => {
    await deleteVenueApi(id);
    setVenues((previous) => previous.filter((venue) => venue.id !== id));
  }, []);

  // Auto-save-on-input for venues: called from addBooking/updateBooking/
  // addEvent/updateEvent below with whatever venue object was just saved.
  // If its name doesn't case-insensitively match an already-saved venue,
  // it's appended to the venues list so it shows up in the picker next
  // time — matching venues are left untouched (never silently overwritten
  // by a booking's possibly-edited copy; the Venues page is the deliberate
  // place to edit a saved venue's own details).
  const ensureVenueSaved = useCallback(async (venue) => {
    if (!venue?.name?.trim()) return;
    const name = venue.name.trim();
    const key = name.toLowerCase();
    if (venueSavePromises.current.has(key)) return venueSavePromises.current.get(key);
    const save = (async () => {
      const matches = await searchVenues(name);
      const exists = matches.some((v) => v.name?.trim().toLowerCase() === key);
      if (!exists) await addVenue({ ...venue, name });
    })().finally(() => venueSavePromises.current.delete(key));
    venueSavePromises.current.set(key, save);
    return save;
  }, [searchVenues, addVenue]);

  // ---- Bookings (real API, not the blob — see the fetch effect above) ----
  // The id must already be set on `booking` — every caller generates one
  // up front (BookingFormPage's emptyForm(), same reasoning as the id-
  // preservation comment on the Booking model: it also has to be known
  // before the first save so document uploads on an unsaved booking have
  // somewhere to attach, and so Save-without-closing can swap the URL into
  // edit mode in place).
  const addBooking = useCallback(async (booking) => {
    if (!booking.id) throw new Error('addBooking requires booking.id to already be set.');
    const patch = { convertedEventId: null, activityLog: [], deletedAt: null, ...booking };
    patch.history = [historyEntry('created', diffBookingFields({}, patch, currentUser?.bookingStatuses))];
    const record = await createBookingApi(patch);
    setBookings((prev) => [...prev, record]);
    if (record.venue) ensureVenueSaved(record.venue).catch(() => {});
    return record;
  }, [currentUser, historyEntry, ensureVenueSaved]);

  const updateBooking = useCallback(async (id, patch) => {
    const existing = bookings.find((b) => b.id === id) || await getBooking(id);
    const next = { ...existing, ...patch };
    const changes = diffBookingFields(existing, next, currentUser?.bookingStatuses);
    const merged = changes.length ? { ...patch, history: [...(existing.history || []), historyEntry('edited', changes)] } : patch;
    const record = await updateBookingApi(id, merged);
    mergeCachedRecord(setBookings, record);
    if (patch.venue) ensureVenueSaved(patch.venue).catch(() => {});
    return record;
  }, [bookings, currentUser, historyEntry, ensureVenueSaved, mergeCachedRecord]);

  // Soft delete — hides the booking from normal views (filtered server-side
  // by GET /api/bookings) but keeps the record, and its history, around so
  // "who deleted this and when" stays answerable.
  const deleteBooking = useCallback(async (id) => {
    const existing = bookings.find((b) => b.id === id) || await getBooking(id);
    const record = await updateBookingApi(id, {
      deletedAt: new Date().toISOString(),
      history: [...(existing.history || []), historyEntry('deleted')],
    });
    setBookings((prev) => prev.filter((b) => b.id !== id));
    return record;
  }, [bookings, historyEntry]);

  // Distinct from deleteBooking above — a completed booking stays fully
  // intact and visible (just filtered into BookingsPage's Completed tab
  // instead of the active list), not soft-deleted/purged. See
  // BookingsPage.jsx's Mark Complete action for the "this booking has a
  // linked event too" prompt that decides whether to also call
  // completeEvent alongside this.
  const completeBooking = useCallback(async (id) => {
    const existing = bookings.find((b) => b.id === id) || await getBooking(id);
    const record = await updateBookingApi(id, {
      completedAt: new Date().toISOString(),
      history: [...(existing.history || []), historyEntry('completed')],
    });
    mergeCachedRecord(setBookings, record);
    return record;
  }, [bookings, historyEntry, mergeCachedRecord]);

  const restoreBooking = useCallback(async (id) => {
    const existing = bookings.find((b) => b.id === id) || await getBooking(id);
    const record = await updateBookingApi(id, {
      completedAt: null,
      history: [...(existing.history || []), historyEntry('restored')],
    });
    mergeCachedRecord(setBookings, record);
    return record;
  }, [bookings, historyEntry, mergeCachedRecord]);

  // ---- Events (real API, not the blob — see the fetch effect above) ----
  // Same id-must-already-be-set contract as addBooking above.
  const addEvent = useCallback(async (event) => {
    if (!event.id) throw new Error('addEvent requires event.id to already be set.');
    const patch = { contractorBookings: [], deletedAt: null, ...event };
    patch.history = [historyEntry('created', diffEventFields({}, patch, currentUser?.eventStatuses))];
    const record = await createEventApi(patch);
    setEvents((prev) => [...prev, record]);
    if (record.venue) ensureVenueSaved(record.venue).catch(() => {});
    return record;
  }, [currentUser, historyEntry, ensureVenueSaved]);

  const updateEvent = useCallback(async (id, patch) => {
    // A cached copy older than the version being saved over would drop history entries added since.
    const cached = events.find((e) => e.id === id);
    const usable = cached && (!patch.expectedUpdatedAt || (cached.history && cached.updatedAt === patch.expectedUpdatedAt));
    const existing = usable ? cached : await getEvent(id);
    const next = { ...existing, ...patch };
    const changes = [
      ...diffEventFields(existing, next, currentUser?.eventStatuses),
      ...diffContractorAssignments(existing, next, contractors),
    ];
    const merged = changes.length ? { ...patch, history: [...(existing.history || []), historyEntry('edited', changes)] } : patch;
    const record = await updateEventApi(id, merged);
    mergeCachedRecord(setEvents, record);
    if (patch.venue) ensureVenueSaved(patch.venue).catch(() => {});
    return record;
  }, [events, currentUser, historyEntry, ensureVenueSaved, contractors, mergeCachedRecord]);

  // Soft delete — same reasoning as deleteBooking above.
  const deleteEvent = useCallback(async (id) => {
    const existing = events.find((e) => e.id === id) || await getEvent(id);
    const record = await updateEventApi(id, {
      deletedAt: new Date().toISOString(),
      history: [...(existing.history || []), historyEntry('deleted')],
    });
    setEvents((prev) => prev.filter((e) => e.id !== id));
    return record;
  }, [events, historyEntry]);

  // Same "stays intact, just moves tabs" reasoning as completeBooking below.
  const completeEvent = useCallback(async (id) => {
    const existing = events.find((e) => e.id === id) || await getEvent(id);
    const record = await updateEventApi(id, {
      completedAt: new Date().toISOString(),
      history: [...(existing.history || []), historyEntry('completed')],
    });
    mergeCachedRecord(setEvents, record);
    return record;
  }, [events, historyEntry, mergeCachedRecord]);

  const restoreEvent = useCallback(async (id) => {
    const existing = events.find((e) => e.id === id) || await getEvent(id);
    const record = await updateEventApi(id, {
      completedAt: null,
      history: [...(existing.history || []), historyEntry('restored')],
    });
    mergeCachedRecord(setEvents, record);
    return record;
  }, [events, historyEntry, mergeCachedRecord]);

  const restoreDeletedEvent = useCallback(async (id) => {
    const existing = await getEvent(id);
    const record = await updateEventApi(id, { deletedAt: null, history: [...(existing.history || []), historyEntry('restored')] });
    mergeCachedRecord(setEvents, record);
    return record;
  }, [historyEntry, mergeCachedRecord]);

  // Spins up the linked Event once a booking is ready to move into staffing —
  // carries over client/date/type and records the link back on the booking.
  // Pre-generates the event id and only links it onto the booking once the
  // event create actually succeeds, so a failure never leaves a booking
  // pointing at an event that doesn't exist.
  const convertBookingToEvent = useCallback(async (bookingId) => {
    const booking = bookings.find((b) => b.id === bookingId) || await getBooking(bookingId);
    if (!booking || booking.convertedEventId) return;
    const client = clients.find((c) => c.id === booking.clientId);
    const name = booking.eventName || [client ? `${client.firstName} ${client.lastName}` : '', booking.eventType]
      .filter(Boolean).join(' ') || 'New Event';
    // `booking` here is the list-lite record (no schedule field, see
    // server/src/routes/bookings.js) — fetch the full record so a booking's
    // schedule actually carries over to the event it converts into.
    const fullBooking = await getBooking(bookingId);
    const event = await addEvent({
      id: uid('evt'),
      name,
      eventType: booking.eventType || '',
      eventDate: booking.eventDate || '',
      clientId: booking.clientId || '',
      brideName: booking.brideName || '',
      groomName: booking.groomName || '',
      guestCount: booking.guestCount ?? '',
      // Full shape (not just whatever keys the booking happens to have) —
      // EventFormPage reads form.venue.<field> directly, so a partial object
      // here would leave some fields undefined instead of controlled empty strings.
      venue: {
        name: '', address1: '', address2: '', city: '', state: '', zip: '', locationNote: '', loadInInfo: '',
        contactName: '', contactEmail: '',
        ...booking.venue,
      },
      schedule: fullBooking.schedule || [],
    });
    await updateBooking(bookingId, {
      convertedEventId: event.id,
    });
    return event;
  }, [bookings, addEvent, updateBooking, clients]);

  // ---- Contractors (real API, not the blob — see the fetch effect above) ----
  // Callers don't await these (matching the fire-and-forget feel of every
  // other add/update/delete here) — the UI updates once the request
  // resolves via setContractors, same eventual-consistency shape as the
  // blob's own optimistic saves.
  const addContractor = useCallback(async (contractor) => {
    const record = await createContractorApi({ id: uid('con'), ...contractor });
    setContractors((prev) => [...prev, record]);
    return record;
  }, []);

  const updateContractor = useCallback(async (id, patch) => {
    const record = await updateContractorApi(id, patch);
    setContractors((prev) => prev.map((c) => (c.id === id ? record : c)));
    return record;
  }, []);

  const deleteContractor = useCallback(async (id) => {
    await deleteContractorApi(id);
    setContractors((prev) => prev.filter((c) => c.id !== id));
    setEvents((prev) => prev.map((event) => ({
      ...event,
      contractorBookings: (event.contractorBookings || []).filter((booking) => booking.contractorId !== id),
    })));
  }, []);

  // ---- Clients (real API, not the blob — see the fetch effect above) ----
  // addClient's return value is actually awaited by callers (unlike most
  // add* here) — BookingFormPage auto-selects a just-created client by its
  // real id, so this has to resolve to the real record, not fire-and-forget.
  const addClient = useCallback(async (client) => {
    const record = await createClientApi({ id: uid('cli'), ...client });
    setClients((prev) => [...prev, record]);
    return record;
  }, []);

  const updateClient = useCallback(async (id, patch) => {
    const record = await updateClientApi(id, patch);
    setClients((prev) => prev.map((c) => (c.id === id ? record : c)));
    return record;
  }, []);

  const deleteClient = useCallback(async (id) => {
    await deleteClientApi(id);
    setClients((prev) => prev.filter((c) => c.id !== id));
    setEvents((prev) => prev.map((event) => (event.clientId === id ? { ...event, clientId: null } : event)));
    setBookings((prev) => prev.map((booking) => (booking.clientId === id ? { ...booking, clientId: null } : booking)));
  }, []);

  // ---- Booking statuses (color-coded + isBooked flag) ----
  const addBookingStatus = useCallback((status) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.bookingStatuses, [...(currentUser.bookingStatuses || []), { id: uid('bstatus'), ...status }]);
  }, [currentUser, patchList]);

  const updateBookingStatus = useCallback((id, patch) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.bookingStatuses, (currentUser.bookingStatuses || []).map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, [currentUser, patchList]);

  const removeBookingStatus = useCallback((id) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.bookingStatuses, (currentUser.bookingStatuses || []).filter((s) => s.id !== id));
  }, [currentUser, patchList]);

  // ---- Custom field lists (simple string lists) ----
  const addContractorType = useCallback((label) => {
    if (!currentUser || !label.trim()) return;
    if (currentUser.contractorTypes.includes(label.trim())) return;
    patchList(LIST_FIELDS.contractorTypes, [...currentUser.contractorTypes, label.trim()]);
  }, [currentUser, patchList]);

  const removeContractorType = useCallback((label) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.contractorTypes, currentUser.contractorTypes.filter((t) => t !== label));
  }, [currentUser, patchList]);

  const addEventType = useCallback((label) => {
    if (!currentUser || !label.trim()) return;
    if (currentUser.eventTypes.includes(label.trim())) return;
    patchList(LIST_FIELDS.eventTypes, [...currentUser.eventTypes, label.trim()]);
  }, [currentUser, patchList]);

  const removeEventType = useCallback((label) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.eventTypes, currentUser.eventTypes.filter((t) => t !== label));
  }, [currentUser, patchList]);

  // ---- Event statuses (color-coded) ----
  const addEventStatus = useCallback((status) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.eventStatuses, [...currentUser.eventStatuses, { id: uid('estatus'), ...status }]);
  }, [currentUser, patchList]);

  const updateEventStatus = useCallback((id, patch) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.eventStatuses, currentUser.eventStatuses.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, [currentUser, patchList]);

  const removeEventStatus = useCallback((id) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.eventStatuses, currentUser.eventStatuses.filter((s) => s.id !== id));
  }, [currentUser, patchList]);

  // ---- Inquiry statuses (color-coded + isConfirmed flag) ----
  const addInquiryStatus = useCallback((status) => {
    if (!currentUser) return;
    const record = { id: uid('inq'), ...status };
    patchList(LIST_FIELDS.inquiryStatuses, [...currentUser.inquiryStatuses, record]);
    return record;
  }, [currentUser, patchList]);

  const updateInquiryStatus = useCallback((id, patch) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.inquiryStatuses, currentUser.inquiryStatuses.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, [currentUser, patchList]);

  const removeInquiryStatus = useCallback((id) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.inquiryStatuses, currentUser.inquiryStatuses.filter((s) => s.id !== id));
  }, [currentUser, patchList]);

  // ---- Email templates ----
  const addEmailTemplate = useCallback((template) => {
    if (!currentUser) return;
    const record = { id: uid('tmpl'), name: '', subject: '', body: '', ...template };
    patchList(LIST_FIELDS.emailTemplates, [...(currentUser.emailTemplates || []), record]);
    return record;
  }, [currentUser, patchList]);

  const updateEmailTemplate = useCallback((id, patch) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.emailTemplates, (currentUser.emailTemplates || []).map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, [currentUser, patchList]);

  const removeEmailTemplate = useCallback((id) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.emailTemplates, (currentUser.emailTemplates || []).filter((t) => t.id !== id));
  }, [currentUser, patchList]);

  // ---- Proposal templates ----
  // Named, reusable sets of custom sections a business can load into a new
  // proposal — replaces the old single silently-auto-cached
  // currentUser.proposalTemplate object, which stays untouched in the blob
  // (harmless dead data) rather than being migrated automatically here; see
  // settings/TemplatesTab.jsx for the one-time opt-in migration.
  const addProposalTemplate = useCallback((template) => {
    if (!currentUser) return;
    const record = { id: uid('ptmpl'), name: '', sections: [], ...template };
    patchList(LIST_FIELDS.proposalTemplates, [...(currentUser.proposalTemplates || []), record]);
    return record;
  }, [currentUser, patchList]);

  const updateProposalTemplate = useCallback((id, patch) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.proposalTemplates, (currentUser.proposalTemplates || []).map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, [currentUser, patchList]);

  const removeProposalTemplate = useCallback((id) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.proposalTemplates, (currentUser.proposalTemplates || []).filter((t) => t.id !== id));
  }, [currentUser, patchList]);

  // ---- Contract templates ----
  // Same idea as proposal templates above, plus a `title` field (what shows
  // on the contract document itself, distinct from `name` which is just the
  // template's label in this management list).
  const addContractTemplate = useCallback((template) => {
    if (!currentUser) return;
    const record = { id: uid('ctmpl'), name: '', title: '', sections: [], ...template };
    patchList(LIST_FIELDS.contractTemplates, [...(currentUser.contractTemplates || []), record]);
    return record;
  }, [currentUser, patchList]);

  const updateContractTemplate = useCallback((id, patch) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.contractTemplates, (currentUser.contractTemplates || []).map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, [currentUser, patchList]);

  const removeContractTemplate = useCallback((id) => {
    if (!currentUser) return;
    patchList(LIST_FIELDS.contractTemplates, (currentUser.contractTemplates || []).filter((t) => t.id !== id));
  }, [currentUser, patchList]);

  // ---- Offerings (reusable line items for proposals/contracts) ----
  const addOffering = useCallback(async (offering) => {
    const record = await createOfferingApi({ id: uid('off'), ...offering });
    setOfferings((previous) => [...previous, record]);
    return record;
  }, []);

  const updateOffering = useCallback(async (id, patch) => {
    const record = await updateOfferingApi(id, patch);
    setOfferings((previous) => previous.map((item) => (item.id === id ? record : item)));
    return record;
  }, []);

  const deleteOffering = useCallback(async (id) => {
    await deleteOfferingApi(id);
    setOfferings((previous) => previous.filter((item) => item.id !== id));
  }, []);

  // ---- Set List Library (reusable set lists, band/orchestra only —
  // pulled into a specific event's own setLists via a deep clone, see
  // SetListsEditorPage.jsx, so editing the event's copy never touches
  // these saved originals) ----
  const addSetListLibraryItem = useCallback(async (setList) => {
    const record = await createSetListLibraryItem({ id: uid('setlistlib'), ...setList });
    setSetListLibrary((previous) => [...previous, record]);
    return record;
  }, []);

  const updateSetListLibraryItem = useCallback(async (id, patch) => {
    const record = await updateSetListLibraryItemApi(id, patch);
    setSetListLibrary((previous) => previous.map((item) => (item.id === id ? record : item)));
    return record;
  }, []);

  const deleteSetListLibraryItem = useCallback(async (id) => {
    await deleteSetListLibraryItemApi(id);
    setSetListLibrary((previous) => previous.filter((item) => item.id !== id));
  }, []);

  // ---- Run of Show Library (reusable show-day timelines, band/orchestra
  // only — pulled into a specific event's own schedule via a client-side
  // deep clone, same pattern as Set List Library above, so editing the
  // event's copy never touches these saved originals) ----
  const addRunOfShowLibraryItem = useCallback(async (item) => {
    const record = await createRunOfShowLibraryItem({ id: uid('runofshowlib'), ...item });
    setRunOfShowLibrary((previous) => [...previous, record]);
    return record;
  }, []);

  const updateRunOfShowLibraryItem = useCallback(async (id, patch) => {
    const record = await updateRunOfShowLibraryItemApi(id, patch);
    setRunOfShowLibrary((previous) => previous.map((item) => (item.id === id ? record : item)));
    return record;
  }, []);

  const deleteRunOfShowLibraryItem = useCallback(async (id) => {
    await deleteRunOfShowLibraryItemApi(id);
    setRunOfShowLibrary((previous) => previous.filter((item) => item.id !== id));
  }, []);

  // ---- Stage Plot Library (reusable stage plots, band/orchestra only —
  // applied to a specific event's own stage plot via a server-side clone,
  // see stagePlots.js's apply-library route, so editing the event's copy
  // never touches these saved originals) ----
  const saveStagePlotToLibrary = useCallback(async (eventId, name) => {
    const record = await saveEventStagePlotToLibrary(eventId, name);
    setStagePlotLibrary((previous) => [record, ...previous]);
    return record;
  }, []);

  // "+ Add Stage Plot" on the library page — a blank template with no event
  // behind it, built directly in StagePlotLibraryEditorPage.jsx.
  const addBlankStagePlotLibraryItem = useCallback(async (name) => {
    const record = await createStagePlotLibraryItem(name);
    setStagePlotLibrary((previous) => [record, ...previous]);
    return record;
  }, []);

  const renameStagePlotLibraryItem = useCallback(async (id, name) => {
    const record = await renameStagePlotLibraryItemApi(id, name);
    setStagePlotLibrary((previous) => previous.map((item) => (item.id === id ? record : item)));
    return record;
  }, []);

  const deleteStagePlotLibraryItem = useCallback(async (id) => {
    await deleteStagePlotLibraryItemApi(id);
    setStagePlotLibrary((previous) => previous.filter((item) => item.id !== id));
  }, []);

  // ---- Contractor Groups (saved ensembles/lineups — "+ Add Ensemble" on
  // EventFormPage.jsx's roster clones a group's contractorIds into that
  // event's own contractorBookings, same "pick a template, clone it, the
  // copy is independent from then on" contract as Set List Library above.
  // Just { id, name, contractorIds }, no per-slot roles — a saved group is
  // a specific set of people, not a staffing template. ) ----
  const addContractorGroup = useCallback(async (group) => {
    const record = await createContractorGroupApi({ id: uid('cgroup'), ...group });
    setContractorGroups((previous) => [...previous, record]);
    return record;
  }, []);

  const updateContractorGroup = useCallback(async (id, patch) => {
    const record = await updateContractorGroupApi(id, patch);
    setContractorGroups((previous) => previous.map((item) => (item.id === id ? record : item)));
    return record;
  }, []);

  const deleteContractorGroup = useCallback(async (id) => {
    await deleteContractorGroupApi(id);
    setContractorGroups((previous) => previous.filter((item) => item.id !== id));
  }, []);

  // ---- Derived helpers ----
  const getContractorById = useCallback((id) => contractors.find((c) => c.id === id), [contractors]);

  // Moved to lib/pricingTiers.js so getOvertimeHours there can share it —
  // re-exported here unchanged so existing useData().computeDurationHours
  // callers (EventFormPage) don't need to change.
  const computeDurationHours = computeDurationHoursUtil;

  // Not Avail contractors don't count toward cost — they're not actually
  // being booked/paid, so their rate shouldn't inflate the event total.
  // getBookingTotal folds in overtime (auto-calculated from the booking's
  // own start/end time against the tier's included hours, or a manual
  // override) alongside the base tier price.
  const computeEventTotalCost = useCallback((event) => {
    return event.contractorBookings.reduce((sum, b) => {
      const status = currentUser?.inquiryStatuses?.find((s) => s.id === b.inquiryStatusId);
      if (statusBucket(status) === 'unavailable') return sum;
      const contractor = getContractorById(b.contractorId);
      return sum + (contractor ? getBookingTotal(b, contractor) : 0);
    }, 0);
  }, [getContractorById, currentUser]);

  const computeClientEventCounts = useCallback((clientId) => {
    const clientEvents = events.filter((e) => e.clientId === clientId);
    const counts = { pending: 0, confirmed: 0, declined: 0 };
    for (const e of clientEvents) {
      const status = currentUser?.eventStatuses?.find((s) => s.id === e.eventStatus);
      const label = (status?.label || '').toLowerCase();
      if (label === 'cancelled' || label === 'declined') counts.declined++;
      else if (label === 'confirmed' || label === 'completed') counts.confirmed++;
      else counts.pending++;
    }
    return counts;
  }, [events, currentUser]);

  const computeVendorStatus = useCallback((event) => {
    if (!event.contractorBookings.length) return { status: 'none', pending: [], confirmed: [] };
    const pending = [];
    const confirmed = [];
    for (const b of event.contractorBookings) {
      const contractor = getContractorById(b.contractorId);
      const inqStatus = currentUser?.inquiryStatuses?.find((s) => s.id === b.inquiryStatusId);
      const entry = { contractor, inqStatus };
      if (inqStatus?.isConfirmed) confirmed.push(entry);
      else pending.push(entry);
    }
    return { status: pending.length === 0 ? 'confirmed' : 'pending', pending, confirmed };
  }, [currentUser, getContractorById]);

  const value = useMemo(() => ({
    contractors,
    clients,
    venues,
    searchVenues,
    loadVenue,
    // Already filtered server-side (GET /api/events, /api/bookings both
    // exclude deletedAt rows) — no client-side filter needed anymore.
    events,
    searchEvents,
    loadEvent,
    bookings,
    searchBookings,
    loadBooking,
    contractorTypes: currentUser?.contractorTypes || [],
    eventTypes: currentUser?.eventTypes || [],
    eventStatuses: currentUser?.eventStatuses || [],
    inquiryStatuses: currentUser?.inquiryStatuses || [],
    bookingStatuses: currentUser?.bookingStatuses || [],
    emailTemplates: currentUser?.emailTemplates || [],
    offerings,
    catalogLoading,
    proposalTemplates: currentUser?.proposalTemplates || [],
    contractTemplates: currentUser?.contractTemplates || [],
    setListLibrary,
    setListLibraryLoading,
    runOfShowLibrary,
    runOfShowLibraryLoading,
    stagePlotLibrary,
    stagePlotLibraryLoading,
    refreshStagePlotLibrary,
    contractorGroups,
    addContractor,
    searchContractors,
    loadContractor,
    loadContractors,
    updateContractor,
    deleteContractor,
    addClient,
    searchClients,
    loadClient,
    updateClient,
    deleteClient,
    computeClientEventCounts,
    addVenue,
    updateVenue,
    deleteVenue,
    addBooking,
    updateBooking,
    deleteBooking,
    completeBooking,
    restoreBooking,
    convertBookingToEvent,
    addBookingStatus,
    updateBookingStatus,
    removeBookingStatus,
    addContractorType,
    removeContractorType,
    addEventType,
    removeEventType,
    addEventStatus,
    updateEventStatus,
    removeEventStatus,
    addInquiryStatus,
    updateInquiryStatus,
    removeInquiryStatus,
    addEmailTemplate,
    updateEmailTemplate,
    removeEmailTemplate,
    addProposalTemplate,
    updateProposalTemplate,
    removeProposalTemplate,
    addContractTemplate,
    updateContractTemplate,
    removeContractTemplate,
    addOffering,
    updateOffering,
    deleteOffering,
    addSetListLibraryItem,
    updateSetListLibraryItem,
    deleteSetListLibraryItem,
    addRunOfShowLibraryItem,
    updateRunOfShowLibraryItem,
    deleteRunOfShowLibraryItem,
    saveStagePlotToLibrary,
    addBlankStagePlotLibraryItem,
    renameStagePlotLibraryItem,
    deleteStagePlotLibraryItem,
    addContractorGroup,
    updateContractorGroup,
    deleteContractorGroup,
    addEvent,
    updateEvent,
    deleteEvent,
    completeEvent,
    restoreEvent, restoreDeletedEvent,
    getContractorById,
    computeDurationHours,
    computeEventTotalCost,
    computeVendorStatus,
  }), [
    currentUser, contractors, clients, venues, offerings, contractorGroups, catalogLoading, setListLibrary, setListLibraryLoading, runOfShowLibrary, runOfShowLibraryLoading, stagePlotLibrary, stagePlotLibraryLoading, searchVenues, loadVenue, bookings, events, searchEvents, loadEvent, searchBookings, loadBooking,
    addContractor, searchContractors, loadContractor, loadContractors, updateContractor, deleteContractor,
    addClient, searchClients, loadClient, updateClient, deleteClient, computeClientEventCounts,
    addVenue, updateVenue, deleteVenue,
    addBooking, updateBooking, deleteBooking, completeBooking, restoreBooking, convertBookingToEvent,
    addBookingStatus, updateBookingStatus, removeBookingStatus,
    addContractorType, removeContractorType,
    addEventType, removeEventType,
    addEventStatus, updateEventStatus, removeEventStatus,
    addInquiryStatus, updateInquiryStatus, removeInquiryStatus,
    addEmailTemplate, updateEmailTemplate, removeEmailTemplate,
    addProposalTemplate, updateProposalTemplate, removeProposalTemplate,
    addContractTemplate, updateContractTemplate, removeContractTemplate,
    addOffering, updateOffering, deleteOffering,
    addSetListLibraryItem, updateSetListLibraryItem, deleteSetListLibraryItem,
    addRunOfShowLibraryItem, updateRunOfShowLibraryItem, deleteRunOfShowLibraryItem,
    refreshStagePlotLibrary, saveStagePlotToLibrary, addBlankStagePlotLibraryItem, renameStagePlotLibraryItem, deleteStagePlotLibraryItem,
    addContractorGroup, updateContractorGroup, deleteContractorGroup,
    addEvent, updateEvent, deleteEvent, completeEvent, restoreEvent, restoreDeletedEvent,
    getContractorById, computeDurationHours, computeEventTotalCost, computeVendorStatus,
  ]);


  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}
