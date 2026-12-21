import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useToast } from '../../components/ui/Toast';
import { disconnectGmail, getGmailStatus, startGmailConnect, syncGmail } from '../../lib/gmail';

// Connect the business's own Gmail / Google Workspace mailbox: GigWorks emails go out from it, and mail with clients and
// contractors comes back into the Inbox.
export default function GmailCard() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getGmailStatus().then((s) => { if (!cancelled) setState(s); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const result = searchParams.get('gmail');
    if (!result) return;
    showToast(result === 'connected' ? 'Gmail connected' : (searchParams.get('message') || 'Could not connect Gmail.'), result === 'connected' ? undefined : 'error');
    const next = new URLSearchParams(searchParams);
    next.delete('gmail'); next.delete('message');
    setSearchParams(next, { replace: true });
    getGmailStatus().then(setState).catch(() => {});
  }, [searchParams, setSearchParams, showToast]);

  if (!state?.gmail?.configured) return null;
  const { gmail, suggestion } = state;
  const run = async (action) => {
    setBusy(true);
    try {
      if (action === 'connect') { window.location.assign(await startGmailConnect()); return; }
      if (action === 'sync') {
        const result = await syncGmail();
        setState((previous) => ({ ...previous, gmail: result.gmail }));
        showToast(result.imported ? `${result.imported} new ${result.imported === 1 ? 'email' : 'emails'} added to your Inbox` : 'Your Inbox is up to date');
      } else {
        setState((previous) => ({ ...previous, gmail: { ...previous.gmail, connected: false, needsReconnect: false, email: null } }));
        await disconnectGmail();
        showToast('Gmail disconnected');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const connected = gmail.connected || gmail.needsReconnect;
  return (
    <div data-testid="gmail-card" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-bold text-slate-700 mb-1">Send and receive with your Gmail</h3>
      {connected ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">
            {gmail.needsReconnect
              ? <>Google needs you to connect <strong>{gmail.email}</strong> again. Until you do, emails go out from the GigWorks address.</>
              : <>Connected as <strong>{gmail.email}</strong>. Emails GigWorks sends come from this address and appear in your Sent folder{gmail.canRead ? `, and your emails with clients and contractors show up in your Inbox${gmail.lastSyncedAt ? ` (last checked ${new Date(gmail.lastSyncedAt).toLocaleString()})` : ''}` : '. Replies are still collected in your GigWorks Inbox'}.</>}
          </p>
          {gmail.lastError && <p className="text-xs text-red-600">{gmail.lastError}</p>}
          <div className="flex flex-wrap gap-2">
            {gmail.needsReconnect
              ? <button type="button" disabled={busy} onClick={() => run('connect')} data-testid="gmail-reconnect-button" className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50">Reconnect</button>
              : gmail.canRead && <button type="button" disabled={busy} onClick={() => run('sync')} data-testid="gmail-sync-button" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold disabled:opacity-50">Check for new mail</button>}
            <button type="button" disabled={busy} onClick={() => run('disconnect')} data-testid="gmail-disconnect-button" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold disabled:opacity-50">Disconnect</button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">
            {suggestion?.domain
              ? <>You signed in with a Google account on <strong>{suggestion.domain}</strong>. Connect it and GigWorks emails will come from <strong>{suggestion.email}</strong>, with no domain setup needed.</>
              : 'Connect your Gmail or Google Workspace mailbox so GigWorks emails come from your own address.'}
          </p>
          <p className="text-xs text-slate-500">{gmail.canRead ? 'GigWorks only copies emails to and from people already in your clients and contractors. ' : 'GigWorks can only send email for you; it cannot read your mailbox. '}You can disconnect at any time.</p>
          <button type="button" disabled={busy} onClick={() => run('connect')} data-testid="gmail-connect-button" className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50">Connect Gmail</button>
        </div>
      )}
    </div>
  );
}
