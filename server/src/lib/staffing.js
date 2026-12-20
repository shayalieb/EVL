// Who is free, who is double booked, and who usually says yes. Worked out from the account's own events, not guessed.
import { statusBucket } from './inquiryStatusBucket.js';

export function suggestStaff({ event, events, contractors, statuses, role = '' }) {
  const statusById = new Map(statuses.map((status) => [status.id, status]));
  const bucketOf = (row) => statusBucket(statusById.get(row.inquiryStatusId));
  const history = new Map();
  const busy = new Map();
  for (const other of events) {
    if (other.id === event.id) continue;
    for (const row of other.contractorBookings || []) {
      const bucket = bucketOf(row);
      const record = history.get(row.contractorId) || { confirmed: 0, declined: 0 };
      if (bucket === 'confirmed') record.confirmed += 1;
      if (bucket === 'unavailable') record.declined += 1;
      history.set(row.contractorId, record);
      if (event.eventDate && other.eventDate === event.eventDate && bucket !== 'unavailable') {
        busy.set(row.contractorId, [...(busy.get(row.contractorId) || []), { eventId: other.id, name: other.name || 'another event', status: bucket }]);
      }
    }
  }
  const nameOf = (contractor) => `${contractor.firstName || ''} ${contractor.lastName || ''}`.trim();
  const byId = new Map(contractors.map((contractor) => [contractor.id, contractor]));
  const assigned = new Set((event.contractorBookings || []).map((row) => row.contractorId));
  const doubleBooked = (event.contractorBookings || [])
    .filter((row) => bucketOf(row) !== 'unavailable' && busy.has(row.contractorId) && byId.has(row.contractorId))
    .map((row) => ({ contractorId: row.contractorId, name: nameOf(byId.get(row.contractorId)), alsoOn: busy.get(row.contractorId) }));

  const wanted = role.trim().toLowerCase();
  const candidates = contractors
    .filter((contractor) => !assigned.has(contractor.id))
    .filter((contractor) => !wanted || [contractor.contractorType1, contractor.contractorType2].some((type) => String(type || '').toLowerCase() === wanted))
    .map((contractor) => {
      const { confirmed = 0, declined = 0 } = history.get(contractor.id) || {};
      return {
        contractorId: contractor.id,
        name: nameOf(contractor),
        roles: [contractor.contractorType1, contractor.contractorType2].filter(Boolean),
        busyOn: busy.get(contractor.id) || [],
        gigs: confirmed,
        declined,
        yesRate: confirmed + declined ? Math.round((confirmed / (confirmed + declined)) * 100) : null,
      };
    })
    .sort((a, b) => Number(!!a.busyOn.length) - Number(!!b.busyOn.length) || (b.yesRate ?? -1) - (a.yesRate ?? -1) || b.gigs - a.gigs || a.name.localeCompare(b.name));
  return { doubleBooked, candidates: candidates.slice(0, 25) };
}
