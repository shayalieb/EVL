import { useEffect, useState } from 'react';
import { useToast } from '../../components/ui/Toast';
import { disconnectApp, listConnectedApps, MCP_URL } from '../../lib/connectedApps';

const when = (value) => (value ? new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never');

// Use GigWorks from Claude, ChatGPT and other AI apps (from a phone, for example), and
// disconnect any of them.
export default function ConnectedAppsCard() {
  const { showToast } = useToast();
  const [apps, setApps] = useState(null);
  const [copied, setCopied] = useState(false);

  const load = () => listConnectedApps().then(setApps).catch(() => setApps([]));
  useEffect(() => { load(); }, []);

  async function disconnect(app) {
    if (!window.confirm(`Disconnect ${app.appName}? It will stop working until you connect it again.`)) return;
    try { await disconnectApp(app.id); showToast('Disconnected'); load(); } catch (err) { showToast(err.message, 'error'); }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(MCP_URL); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { showToast('Copy failed. Select the address and copy it.', 'error'); }
  }

  return (
    <section className="space-y-3 border-t border-slate-100 pt-6" data-testid="connected-apps-card">
      <h3 className="text-sm font-bold text-slate-700">Use GigWorks from your AI app</h3>
      <p className="text-sm text-slate-500">Add GigWorks as a connector in Claude, ChatGPT or another AI app that supports MCP, then ask it to check your schedule, add a client or send a contract, even from your phone. Changes only happen after you confirm them.</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-800" data-testid="mcp-url">{MCP_URL}</code>
        <button type="button" onClick={copy} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">{copied ? 'Copied' : 'Copy address'}</button>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-500">
        <li>In your AI app, open its connector settings and choose to add a custom connector.</li>
        <li>Paste the address above and continue. You will be sent here to sign in and press Allow.</li>
        <li>Ask it something like "What is on my schedule this week?"</li>
      </ol>
      {apps?.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {apps.map((app) => (
            <li key={app.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm" data-testid="connected-app">
              <span><strong>{app.appName}</strong><span className="block text-xs text-slate-500">Connected {when(app.connectedAt)} · last used {when(app.lastUsedAt)}</span></span>
              <button type="button" onClick={() => disconnect(app)} className="text-xs font-semibold text-red-600 hover:underline">Disconnect</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
