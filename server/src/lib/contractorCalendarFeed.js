// The subscription calendar a contractor adds to Google/Apple/Outlook from their gigs link. One VEVENT per gig, with a stable
// UID so a changed time or venue updates the same entry instead of duplicating it. Nothing about money goes in here: the
// feed is fetched and stored by the contractor's calendar service, so it carries only what is needed to show up on time.

const escapeText = (value) => String(value ?? '').replace(/\r/g, '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

// RFC 5545 asks for lines of at most 75 octets; fold on character boundaries so a multi-byte character is never split.
function foldLine(line) {
  if (Buffer.byteLength(line) <= 75) return line;
  const parts = [];
  let current = '';
  for (const character of line) {
    const limit = parts.length ? 74 : 75; // continuation lines start with a space
    if (Buffer.byteLength(current + character) > limit) { parts.push(current); current = ''; }
    current += character;
  }
  parts.push(current);
  return parts.map((part, index) => (index ? ` ${part}` : part)).join('\r\n');
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const compactDate = (iso) => iso.replace(/-/g, '');

function addDays(iso, days) {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

// Wall-clock times, as in the one-off invite: the gig happens where the venue is, and no zone is stored. A gig with no start
// time is an all-day entry; an end at or before the start means it runs past midnight.
export function gigTimes(gig) {
  if (!DATE.test(gig.eventDate || '')) return null;
  const start = TIME.exec(gig.startTime || '');
  if (!start) return { allDay: true, start: compactDate(gig.eventDate), end: compactDate(addDays(gig.eventDate, 1)) };
  const end = TIME.exec(gig.endTime || '');
  const startKey = `${compactDate(gig.eventDate)}T${start[1]}${start[2]}00`;
  let endDate = gig.eventDate;
  let endKey;
  if (end) {
    if (`${end[1]}${end[2]}` <= `${start[1]}${start[2]}`) endDate = addDays(gig.eventDate, 1);
    endKey = `${compactDate(endDate)}T${end[1]}${end[2]}00`;
  } else {
    const hour = Math.min(23, Number(start[1]) + 3);
    endKey = `${compactDate(gig.eventDate)}T${String(hour).padStart(2, '0')}${start[2]}00`;
  }
  return { allDay: false, start: startKey, end: endKey };
}

function venueLine(venue) {
  return [venue?.name, venue?.address, [venue?.city, venue?.state].filter(Boolean).join(', '), venue?.zipCode].filter(Boolean).join(', ');
}

export function buildContractorFeed({ gigs, businessName, token, frontendUrl, now = new Date() }) {
  const stamp = `${now.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;
  const pageUrl = `${frontendUrl}/gigs/${token}`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GigWorks//My Gigs//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(`${businessName || 'GigWorks'} gigs`)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  for (const gig of gigs) {
    const times = gigTimes(gig);
    if (!times) continue;
    const tentative = gig.bucket === 'tentative';
    const description = [
      tentative ? 'Not confirmed yet. Open your gigs page to accept or decline.' : '',
      gig.callTime ? `Call time: ${gig.callTime}` : '',
      gig.venue?.notes ? `Venue notes: ${gig.venue.notes}` : '',
      `Your gigs page: ${pageUrl}`,
    ].filter(Boolean).join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:gig-${gig.id}-${token.slice(0, 12)}@gigworks`,
      `DTSTAMP:${stamp}`,
      times.allDay ? `DTSTART;VALUE=DATE:${times.start}` : `DTSTART:${times.start}`,
      times.allDay ? `DTEND;VALUE=DATE:${times.end}` : `DTEND:${times.end}`,
      `SUMMARY:${escapeText(`${tentative ? 'Tentative: ' : ''}${gig.name || 'Gig'}`)}`,
      venueLine(gig.venue) ? `LOCATION:${escapeText(venueLine(gig.venue))}` : null,
      `DESCRIPTION:${escapeText(description)}`,
      `URL:${pageUrl}`,
      `STATUS:${tentative ? 'TENTATIVE' : 'CONFIRMED'}`,
      'TRANSP:OPAQUE',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.filter(Boolean).map(foldLine).join('\r\n')}\r\n`;
}
