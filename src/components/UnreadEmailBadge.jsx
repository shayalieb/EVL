import { useNavigate } from 'react-router-dom';

// "✉ 2 new" on a list row: replies waiting on that booking or event. Opens its email.
export default function UnreadEmailBadge({ count, path }) {
  const navigate = useNavigate();
  if (!count) return null;
  return (
    <button type="button" onClick={() => navigate(path)} title="Unread email — open" data-testid="row-unread-email" className="ml-2 inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 align-middle text-[11px] font-bold text-rose-700 hover:bg-rose-200">
      ✉ {count} new
    </button>
  );
}
