import { useState } from 'react';
import { useAuth } from '../context/AuthContext';

// A single dismissible line the first time someone lands on a busy page. Once closed it stays closed for that person.
export default function FirstVisitHint({ id, children, className = '' }) {
  const { currentUser } = useAuth();
  const key = `gigworksHint:${id}:${currentUser?.id || 'me'}`;
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  if (hidden) return null;
  const close = () => { setHidden(true); try { localStorage.setItem(key, '1'); } catch { /* optional */ } };
  return (
    <div data-testid={`hint-${id}`} role="note" className={`mb-4 flex items-start justify-between gap-3 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3.5 py-2 text-sm text-indigo-900 ${className}`}>
      <span><span aria-hidden="true">💡 </span>{children}</span>
      <button type="button" onClick={close} data-testid={`hint-${id}-dismiss`} aria-label="Got it, hide this tip" className="shrink-0 text-xs font-semibold text-indigo-600 hover:text-indigo-800">Got it</button>
    </div>
  );
}
