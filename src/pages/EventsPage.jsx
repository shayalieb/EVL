import UnreadEmailBadge from '../components/UnreadEmailBadge';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import ScrollShadow from '../components/ui/ScrollShadow';
import MarkCompleteModal from '../components/MarkCompleteModal';
import Tooltip from '../components/ui/Tooltip';
import Badge from '../components/ui/Badge';
import Tabs from '../components/ui/Tabs';
import { useToast } from '../components/ui/Toast';
import EventsCalendarView from '../components/events/EventsCalendarView';
import SearchInput from '../components/ui/SearchInput';
import FilterSelect from '../components/ui/FilterSelect';
import Pagination from '../components/ui/Pagination';
import { formatCurrency as currency } from '../lib/format';
import { queryEventRange, queryEvents } from '../lib/events';
import { getBookingByEvent } from '../lib/bookings';
import { useServerList } from '../lib/useServerList';
import { useContractorHydration } from '../lib/useContractorHydration';
import { eventCostingStatus } from '../lib/eventCosting';

const VIEW_TABS = [
  { id: 'list', label: 'List' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'completed', label: 'Completed' },
];

function formatDateWithWeekday(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export default function EventsPage() {
  const {
    contractors, inquiryStatuses, eventStatuses, eventTypes,
    deleteEvent, completeEvent, restoreEvent, restoreDeletedEvent, completeBooking,
    computeEventTotalCost, computeVendorStatus, getContractorById,
  } = useData();
  const { can } = useAuth();
  const canEdit = can('manageEvents');
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const groupId = searchParams.get('groupId') || '';
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [completeTarget, setCompleteTarget] = useState(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('createdAt');
  const [activeTab, setActiveTab] = useState('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('');
  const [contractorsFilter, setContractorsFilter] = useState('');
  const [calendarEvents, setCalendarEvents] = useState([]);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  async function handleDelete() {
    await deleteEvent(deleteTarget.id);
    refresh();
    showToast('Event deleted');
    setDeleteTarget(null);
  }

  // The reverse of BookingsPage's lookup — a Booking points forward at its
  // converted Event via convertedEventId, so finding the source booking
  // from here means searching for it rather than following a field.
  async function handleMarkComplete(evt) {
    const linkedBooking = await getBookingByEvent(evt.id);
    if (linkedBooking && !linkedBooking.completedAt) {
      setCompleteTarget({ event: evt, linkedBooking });
      return;
    }
    await completeEvent(evt.id);
    refresh();
    showToast('Event marked complete');
  }

  async function handleConfirmComplete({ includePrimary, includeLinked }) {
    const { event: evt, linkedBooking } = completeTarget;
    if (includePrimary) await completeEvent(evt.id);
    if (includeLinked && linkedBooking) await completeBooking(linkedBooking.id);
    refresh();
    showToast('Marked complete');
    setCompleteTarget(null);
  }

  async function handleRestore(evt) {
    await restoreEvent(evt.id);
    refresh();
    showToast('Event restored to active');
  }

  async function handleUndelete(evt) {
    try {
      await restoreDeletedEvent(evt.id);
      refresh();
      showToast('Event restored');
    } catch (err) {
      showToast(err.message || 'Could not restore the event', 'error');
    }
  }

  const hasFilters = !!(search || statusFilter || vendorFilter || eventTypeFilter || contractorsFilter);
  const { items: pagedEvents, pageCount, pageSize, total: totalItems, loading, error, refresh } = useServerList(
    () => queryEvents({ page, pageSize: 25, view: ['completed', 'deleted'].includes(activeTab) ? activeTab : 'active', search, groupId, status: statusFilter, vendor: vendorFilter, eventType: eventTypeFilter, contractors: contractorsFilter, sort, direction: sort === 'createdAt' || sort === 'updatedAt' ? 'desc' : 'asc' }),
    [page, activeTab, search, groupId, statusFilter, vendorFilter, eventTypeFilter, contractorsFilter, sort],
  );
  useContractorHydration([...pagedEvents, ...calendarEvents].flatMap((event) => (event.contractorBookings || []).map((booking) => booking.contractorId)));
  useEffect(() => { setPage(1); }, [activeTab, search, statusFilter, vendorFilter, eventTypeFilter, contractorsFilter]);

  const loadCalendarRange = useCallback(async (from, to) => {
    setCalendarLoading(true);
    setCalendarError('');
    try {
      const items = await queryEventRange({
        from, to,
        view: 'active',
        search,
        groupId,
        status: statusFilter,
        vendor: vendorFilter,
        eventType: eventTypeFilter,
        contractors: contractorsFilter,
        sort: 'eventDate',
        direction: 'asc',
      });
      setCalendarEvents(items);
    } catch (loadError) {
      setCalendarError(loadError.message || 'Unable to load this calendar range.');
    } finally {
      setCalendarLoading(false);
    }
  }, [search, groupId, statusFilter, vendorFilter, eventTypeFilter, contractorsFilter]);

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">Events</h2>
          <p data-testid="events-subtitle" className="mt-0.5 text-sm text-slate-500">Confirmed gigs you are running: people, plans and money for each one.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate(groupId ? `/events/new?groupId=${groupId}` : '/events/new')}
          disabled={!canEdit}
          data-testid="events-add-button"
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          + Add Event
        </button>
      </div>

      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <Tabs tabs={canEdit ? [...VIEW_TABS, { id: 'deleted', label: 'Deleted' }] : VIEW_TABS} activeTab={activeTab} onChange={setActiveTab} />
        <div className="flex items-center gap-2 flex-wrap">
          <SearchInput value={search} onChange={setSearch} placeholder="Search events…" className="w-56" testId="events-search-input" />
          <button type="button" onClick={() => setShowFilters((open) => !open)} aria-expanded={showFilters} data-testid="events-filters-toggle" className="sm:hidden min-h-11 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-600">
            {showFilters ? 'Hide filters' : hasFilters ? 'Filters (on)' : 'Filters'}
          </button>
          <div className={`${showFilters ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-2 sm:contents`}>
            <FilterSelect
              value={statusFilter}
              onChange={setStatusFilter}
              allLabel="All Statuses"
              options={eventStatuses.map((s) => ({ value: s.id, label: s.label }))}
              testId="events-status-filter"
            />
            <FilterSelect
              value={vendorFilter}
              onChange={setVendorFilter}
              allLabel="All Vendor Statuses"
              options={[
                { value: 'confirmed', label: 'Confirmed' },
                { value: 'pending', label: 'Pending' },
                { value: 'none', label: 'None' },
              ]}
              testId="events-vendor-filter"
            />
            <FilterSelect
              value={eventTypeFilter}
              onChange={setEventTypeFilter}
              allLabel="All Event Types"
              options={eventTypes.map((t) => ({ value: t, label: t }))}
              testId="events-event-type-filter"
            />
            <FilterSelect
              value={contractorsFilter}
              onChange={setContractorsFilter}
              allLabel="All Contractor Counts"
              options={[
                { value: 'has', label: 'Has Contractors' },
                { value: 'none', label: 'No Contractors' },
              ]}
              testId="events-contractors-filter"
            />
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort events" className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-600">
              <option value="createdAt">Newest added</option>
              <option value="eventDate">Event date</option>
              <option value="name">Event name</option>
              <option value="updatedAt">Recently updated</option>
            </select>
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={() => { setSearch(''); setStatusFilter(''); setVendorFilter(''); setEventTypeFilter(''); setContractorsFilter(''); }}
              data-testid="events-clear-filters-button"
              className="text-sm font-semibold text-slate-500 hover:text-slate-700"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {activeTab === 'calendar' ? (
        <EventsCalendarView
          events={calendarEvents}
          eventStatuses={eventStatuses}
          onSelectEvent={(evt) => navigate(`/events/${evt.id}`)}
          onRangeChange={loadCalendarRange}
          loading={calendarLoading}
          error={calendarError}
        />
      ) : (
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <ScrollShadow>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">
                <th className="hidden sm:table-cell px-4 py-3">Status</th>
                <th className="px-4 py-3">Event Name</th>
                <th className="hidden sm:table-cell px-4 py-3">Date</th>
                <th className="hidden sm:table-cell px-4 py-3"># Contractors</th>
                <th className="hidden sm:table-cell px-4 py-3">Total Cost</th>
                <th className="hidden sm:table-cell px-4 py-3">Vendor Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {!loading && pagedEvents.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    {error || (activeTab === 'deleted'
                      ? 'No deleted events. A deleted event stays here for 30 days.'
                      : activeTab === 'completed'
                      ? 'No completed events yet.'
                      : totalItems === 0 && !hasFilters
                        ? 'No events yet. Add your first event to start booking contractors.'
                        : 'No events match your search or filters.')}
                  </td>
                </tr>
              )}
              {pagedEvents.map((evt) => {
                const status = eventStatuses.find((s) => s.id === evt.eventStatus);
                const total = computeEventTotalCost(evt);
                const costing = eventCostingStatus(evt, contractors, inquiryStatuses);
                const vendor = computeVendorStatus(evt);
                const count = evt.contractorBookings.length;

                return (
                  <tr key={evt.id} data-testid="event-row" className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                    <td className="hidden sm:table-cell px-4 py-3">
                      {status ? (
                        <Badge color={status.color}>{status.label}</Badge>
                      ) : (
                        <button type="button" onClick={() => navigate(`/events/${evt.id}`)} className="text-amber-700 font-semibold hover:underline">Status required</button>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {activeTab !== 'deleted' ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/events/${evt.id}`)}
                          data-testid="event-row-name-link"
                          className="hover:text-indigo-600 hover:underline text-left"
                        >
                          {evt.name}
                        </button>
                      ) : (
                        <span>{evt.name}</span>
                      )}
                      {/* On a phone the status and date columns are folded in under the name. */}
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-normal text-slate-500 sm:hidden">
                        <span>{formatDateWithWeekday(evt.eventDate)}</span>
                        {status && <Badge color={status.color}>{status.label}</Badge>}
                      </div>
                      <UnreadEmailBadge count={evt.unreadEmails} path={`/events/${evt.id}?panel=email`} />
                    </td>
                    <td className="hidden sm:table-cell px-4 py-3 text-slate-600">{formatDateWithWeekday(evt.eventDate)}</td>
                    <td className="hidden sm:table-cell px-4 py-3">
                      {count === 0 ? (
                        <span className={evt.noOutsideContractorsNeeded ? 'text-slate-500' : 'text-amber-700 font-semibold'}>
                          {evt.noOutsideContractorsNeeded ? 'Not needed' : 'Not staffed'}
                        </span>
                      ) : (
                        <Tooltip content={
                          <div className="space-y-1">
                            {evt.contractorBookings.map((b) => {
                              const c = getContractorById(b.contractorId);
                              if (!c) return null;
                              return (
                                <div key={b.contractorId}>
                                  {c.firstName} {c.lastName} — {c.contractorType1}{c.contractorType2 ? ` / ${c.contractorType2}` : ''}
                                </div>
                              );
                            })}
                          </div>
                        }>
                          <span className="underline decoration-dotted cursor-default text-slate-700">{count}</span>
                        </Tooltip>
                      )}
                    </td>
                    <td className="hidden sm:table-cell px-4 py-3 text-slate-700 font-medium">
                      {costing.complete ? (
                        total > 0 ? currency(total) : <span className="text-slate-500">No contractor costs</span>
                      ) : (
                        <button type="button" onClick={() => navigate(`/events/${evt.id}`)} className="text-amber-700 font-semibold hover:underline">Costing incomplete</button>
                      )}
                    </td>
                    <td className="hidden sm:table-cell px-4 py-3">
                      {vendor.status === 'none' ? (
                        <span className={evt.noOutsideContractorsNeeded ? 'text-slate-500' : 'text-amber-700'}>
                          {evt.noOutsideContractorsNeeded ? 'Not needed' : 'Not started'}
                        </span>
                      ) : (
                        <Tooltip content={
                          <div className="space-y-2">
                            {vendor.pending.length > 0 && (
                              <div>
                                <div className="font-semibold text-slate-300">Waiting on:</div>
                                {vendor.pending.map((p) => p.contractor && (
                                  <div key={p.contractor.id}>{p.contractor.firstName} {p.contractor.lastName} ({p.inqStatus?.label || 'Unknown'})</div>
                                ))}
                              </div>
                            )}
                            {vendor.confirmed.length > 0 && (
                              <div>
                                <div className="font-semibold text-slate-300">Confirmed:</div>
                                {vendor.confirmed.map((p) => p.contractor && (
                                  <div key={p.contractor.id}>{p.contractor.firstName} {p.contractor.lastName}</div>
                                ))}
                              </div>
                            )}
                          </div>
                        }>
                          <span>
                            <Badge color={vendor.status === 'confirmed' ? '#22c55e' : '#eab308'}>
                              {vendor.status === 'confirmed' ? 'Confirmed' : 'Pending'}
                            </Badge>
                          </span>
                        </Tooltip>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {canEdit && activeTab === 'deleted' ? (
                        <div className="flex justify-end">
                          <button type="button" onClick={() => handleUndelete(evt)} data-testid="event-row-undelete-button" className="min-h-9 px-2 py-1 rounded-lg text-xs font-semibold text-indigo-600 hover:bg-indigo-50 whitespace-nowrap">↺ Restore</button>
                        </div>
                      ) : canEdit && activeTab === 'completed' ? (
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleRestore(evt)}
                            data-testid="event-row-restore-button"
                            className="px-2 py-1 rounded-lg text-xs font-semibold text-indigo-600 hover:bg-indigo-50 whitespace-nowrap"
                          >
                            ↺ Restore
                          </button>
                        </div>
                      ) : canEdit && (
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => navigate(`/events/${evt.id}`)}
                            data-testid="event-row-edit-button"
                            className="p-2 min-w-9 min-h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                            aria-label="Edit event"
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMarkComplete(evt)}
                            data-testid="event-row-complete-button"
                            className="p-2 min-w-9 min-h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50"
                            aria-label="Mark event complete"
                          >
                            ✓
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(evt)}
                            data-testid="event-row-delete-button"
                            className="p-2 min-w-9 min-h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                            aria-label="Delete event"
                          >
                            🗑
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollShadow>
        <Pagination page={page} pageCount={pageCount} onChange={setPage} totalItems={totalItems} pageSize={pageSize} testId="events-pagination" />
      </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete event?"
        description={`This removes "${deleteTarget?.name}" and its contractor bookings from your active events. It's permanently erased after 30 days — until then it can still be recovered.`}
        confirmText={deleteTarget?.name || undefined}
      />

      <MarkCompleteModal
        open={!!completeTarget}
        onClose={() => setCompleteTarget(null)}
        onConfirm={handleConfirmComplete}
        primaryLabel={`Event: ${completeTarget?.event?.name || 'this event'}`}
        linkedLabel={completeTarget?.linkedBooking ? `Also mark its booking: ${completeTarget.linkedBooking.eventName || 'this booking'}` : null}
      />
    </div>
  );
}
