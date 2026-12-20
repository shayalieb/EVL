import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { getBooking } from '../lib/bookings';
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

// What someone with "view bookings" sees. No money and nothing that can be changed.
export default function BookingViewPage() {
  const { bookingId } = useParams();
  const { clients } = useData();
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setBooking(null);
    setError('');
    getBooking(bookingId).then(setBooking).catch((err) => setError(err.message || 'Unable to load this booking.'));
  }, [bookingId]);

  if (error) return <p role="alert" className="text-sm text-red-600">{error}</p>;
  if (!booking) return <p className="text-sm text-slate-400">Loading…</p>;

  const client = clients.find((item) => item.id === booking.clientId);
  const venue = booking.venue || {};
  const schedule = (booking.schedule || []).filter((item) => item.time || item.name || item.details);

  return (
    <div className="max-w-3xl mx-auto" data-testid="booking-view-page">
      <Link to="/bookings" className="text-xs font-semibold text-slate-400 hover:text-slate-600">&larr; All bookings</Link>
      <h1 className="text-2xl font-bold text-slate-800 mt-1">{booking.eventName || 'Untitled booking'}</h1>
      <p className="text-sm text-slate-500 mb-4">View only</p>
      <div className={card}>
        <h2 className="text-sm font-bold text-slate-700 mb-3">Details</h2>
        <Rows items={[
          ['Client', client ? `${client.firstName} ${client.lastName}` : ''],
          ['Date', formatEventDate(booking.eventDate)],
          ['Type', booking.eventType],
          ['Guests', booking.guestCount],
          ['Notes', booking.notes],
        ]} />
        {booking.convertedEventId && <Link to={`/events/${booking.convertedEventId}`} className="inline-block mt-3 text-sm font-semibold text-indigo-600 hover:underline">View event &rarr;</Link>}
      </div>
      <div className={card}>
        <h2 className="text-sm font-bold text-slate-700 mb-3">Venue</h2>
        <Rows items={[
          ['Name', venue.name],
          ['Address', formatVenueLine(venue)],
          ['Contact', [venue.contactName, venue.contactPhone, venue.contactEmail].filter(Boolean).join('\n')],
          ['Load in', venue.loadInInfo],
          ['Location note', venue.locationNote],
        ]} />
      </div>
      {schedule.length > 0 && (
        <div className={card}>
          <h2 className="text-sm font-bold text-slate-700 mb-3">Schedule</h2>
          <Rows items={schedule.map((item, index) => [item.time || `Item ${index + 1}`, [item.name, item.details].filter(Boolean).join('\n')])} />
        </div>
      )}
    </div>
  );
}
