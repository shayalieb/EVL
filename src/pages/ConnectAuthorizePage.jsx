import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { approveConnectRequest, denyConnectRequest, getConnectRequest } from '../lib/connectedApps';
import Logo from '../components/ui/Logo';

// Where an AI app (Claude, ChatGPT, ...) sends someone to connect their GigWorks account.
// Nothing is shared until they press Allow.
export default function ConnectAuthorizePage() {
  const { currentUser, authLoading } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const requestId = searchParams.get('request') || '';
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  useEffect(() => {
    if (!currentUser || !requestId) return;
    getConnectRequest(requestId).then(setInfo).catch((err) => setError(err.message));
  }, [currentUser, requestId]);

  async function decide(approve) {
    setWorking(true);
    try {
      const { redirectUrl } = await (approve ? approveConnectRequest(requestId) : denyConnectRequest(requestId));
      if (redirectUrl) window.location.assign(redirectUrl);
      else setError('This request is no longer valid.');
    } catch (err) {
      setError(err.message);
      setWorking(false);
    }
  }

  if (authLoading) return null;
  const shell = (children) => (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm" data-testid="connect-authorize">
        <Logo className="mb-5 h-7 w-auto" />
        {children}
      </div>
    </div>
  );

  if (!requestId) return shell(<p className="text-sm text-slate-600">This link is missing its connection request. Start again from your AI app.</p>);
  if (!currentUser) {
    const next = `${location.pathname}${location.search}`;
    return shell(<>
      <h1 className="text-xl font-bold text-slate-900">Sign in to connect</h1>
      <p className="mt-2 text-sm text-slate-600">Sign in to GigWorks to continue connecting your AI app.</p>
      <Link to={`/auth?next=${encodeURIComponent(next)}`} data-testid="connect-signin-link" className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Sign in</Link>
    </>);
  }
  if (error) return shell(<><h1 className="text-xl font-bold text-slate-900">Can't connect</h1><p className="mt-2 text-sm text-red-600" data-testid="connect-error">{error}</p></>);
  if (!info) return shell(<p className="text-sm text-slate-400">Loading…</p>);

  return shell(<>
    <h1 className="text-xl font-bold text-slate-900">Connect {info.appName} to GigWorks?</h1>
    <p className="mt-2 text-sm text-slate-600">{info.appName} will be able to act as you in <strong>{info.accountName}</strong>, with the same permissions you have in GigWorks.</p>
    <ul className="mt-4 space-y-1.5 text-sm text-slate-700">
      <li>✓ Look up your schedule, bookings, clients, invoices and more</li>
      <li>✓ Prepare changes, which only happen after you confirm them in that app</li>
      <li>✓ Send documents you approve, such as proposals, invoices and contracts</li>
    </ul>
    <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Only continue if you started this from {info.appName}. You will be sent back to <strong>{info.returnsTo}</strong>. You can disconnect at any time in Settings.</p>
    <div className="mt-5 flex gap-2">
      <button type="button" disabled={working} onClick={() => decide(true)} data-testid="connect-allow-button" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">Allow</button>
      <button type="button" disabled={working} onClick={() => decide(false)} data-testid="connect-deny-button" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
    </div>
  </>);
}
