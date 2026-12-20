import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getEvent } from '../lib/events';
import { formatEventDate, formatVenueLine } from '../lib/format';

const card = 'bg-white rounded-xl border border-slate-200 p-5 mb-4';

function Rows({ items }) {
  const filled = items.filter(([, value]) => value);
  if (!filled.length) return <p className="text-sm text-slate-400">Nothing entered yet.</p>;
  return (
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
      {filled.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="font-semibold text-slate-500">{label}</dt>
          <dd className="whitespace-pre-wrap break-words text-slate-800">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// What someone with "view events" sees. No money and nothing that can be changed.
export default function EventViewPage() {
  const { eventId } = useParams();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setEvent(null);
    setError('');
    getEvent(eventId).then(setEvent).catch((err) => setError(err.message || 'Unable to load this event.'));
  }, [eventId]);

  if (error) return <p role="alert" className="text-sm text-red-600">{error}</p>;
  if (!event) return <p className="text-sm text-slate-400">Loading…</p>;

  const venue = event.venue || {};
  const schedule = (event.schedule || []).filter((item) => item.time || item.name || item.details);
  const phone = (number, ext) => (number && ext ? `${number} ext. ${ext}` : number);

  return (
    <div className="max-w-3xl mx-auto" data-testid="event-view-page">
      <Link to="/events" className="text-xs font-semibold text-slate-400 hover:text-slate-600">&larr; All events</Link>
      <h1 className="text-2xl font-bold text-slate-800 mt-1">{event.name || 'Untitled event'}</h1>
      <p className="text-sm text-slate-500 mb-4">View only</p>
      <div className={card}>
        <h2 className="text-sm font-bold text-slate-700 mb-3">Details</h2>
        <Rows items={[
          ['Date', [event.eventDayOfTheWeek, formatEventDate(event.eventDate)].filter(Boolean).join(', ')],
          ['Time', [event.startTime, event.endTime].filter(Boolean).join(' – ')],
          ['Type', event.eventType],
          ['Guests', event.guestCount],
          ['Contact', [phone(event.contactPhone, event.contactPhoneExt), event.contactEmail].filter(Boolean).join('\n')],
          ['Notes', event.eventNote],
        ]} />
      </div>
      <div className={card}>
        <h2 className="text-sm font-bold text-slate-700 mb-3">Venue</h2>
        <Rows items={[
          ['Address', formatVenueLine(venue)],
          ['Where to go', venue.locationNote],
          ['Load-in', venue.loadInInfo],
          ['Contact', [venue.contactName, phone(venue.contactPhone, venue.contactPhoneExt), venue.contactEmail].filter(Boolean).join('\n')],
        ]} />
      </div>
      {schedule.length > 0 && (
        <div className={card}>
          <h2 className="text-sm font-bold text-slate-700 mb-3">Schedule</h2>
          {schedule.map((item) => (
            <div key={item.id} className="flex gap-3 border-t border-slate-100 py-2 text-sm first:border-0">
              <span className="w-16 shrink-0 font-semibold text-slate-500">{item.time}</span>
              <span className="min-w-0"><span className="text-slate-800">{item.name}</span>{item.details && <span className="block whitespace-pre-wrap text-slate-500">{item.details}</span>}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
