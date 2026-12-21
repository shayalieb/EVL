import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import useConfirm from '../../components/ui/useConfirm';
import { checkEmailDomainDns, enableEmailDomainReceiving, getEmailDomain, createEmailDomain, createCustomEmailDomain, verifyEmailDomain, replaceEmailDomain, cancelEmailDomainReplacement, removeEmailDomain, sendEmailDomainTest, updateEmailSenderAddress } from '../../lib/emailDomains';
import GmailCard from './GmailCard';
import { DNS_PROVIDERS, DNS_PROVIDER_GUIDANCE, getDnsRecordPurpose, getDnsRecordStatus } from '../../lib/emailDomainDns';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';

const STATUS_LABEL = { pending: 'Pending Verification', verified: 'Verified', failed: 'Failed' };
const STATUS_COLOR = { pending: '#eab308', verified: '#22c55e', failed: '#ef4444' };

export default function EmailDomainTab() {
  const { showToast } = useToast();
  const [askConfirm, confirmDialog] = useConfirm();
  const [dnsCheck, setDnsCheck] = useState(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [domain, setDomain] = useState(null);
  const [rootDomain, setRootDomain] = useState('gigworks.io');
  const [loadError, setLoadError] = useState('');
  const [mode, setMode] = useState('custom'); // 'subdomain' | 'custom'
  const [subdomain, setSubdomain] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [creating, setCreating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [dnsProvider, setDnsProvider] = useState('other');
  const [changing, setChanging] = useState(false);
  const [replacementDomain, setReplacementDomain] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [testing, setTesting] = useState(false);
  const [senderLocalPart, setSenderLocalPart] = useState('hello');
  const [savingSender, setSavingSender] = useState(false);

  function load() {
    getEmailDomain()
      .then(({ domain: d, rootDomain: rd }) => { setDomain(d); setRootDomain(rd); setSenderLocalPart(d?.senderLocalPart || 'hello'); })
      .catch((err) => setLoadError(err.message));
  }

  useEffect(load, []);

  async function handleCreateSubdomain(e) {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await createEmailDomain(subdomain);
      setDomain(created);
      showToast('Email domain requested — verifying now');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setCreating(false);
    }
  }

  // A domain that already receives mail needs a deliberate second yes.
  function handleDomainError(err, retry) {
    if (err.body?.code !== 'DOMAIN_HAS_EMAIL') return showToast(err.message, 'error');
    return askConfirm({ title: 'This domain already receives email', description: err.message, confirmLabel: 'Use it anyway', onConfirm: retry });
  }

  async function connectCustom(options) {
    setCreating(true);
    try {
      const created = await createCustomEmailDomain(customDomain, options);
      setDomain(created);
      showToast('Domain added — connect the DNS records below to enable sending and Inbox');
    } catch (err) {
      handleDomainError(err, () => connectCustom({ confirmExistingMail: true }));
    } finally {
      setCreating(false);
    }
  }

  function handleCreateCustom(e) {
    e.preventDefault();
    connectCustom();
  }

  async function handleDnsCheck() {
    setLookingUp(true);
    try { setDnsCheck(await checkEmailDomainDns()); }
    catch (err) { showToast(err.message, 'error'); }
    finally { setLookingUp(false); }
  }

  async function handleEnableReceiving() {
    setChecking(true);
    try {
      setDomain(await enableEmailDomainReceiving());
      showToast('Receiving records are ready — add the Inbox receiving record at your DNS provider');
    } catch (err) { showToast(err.message, 'error'); }
    finally { setChecking(false); }
  }

  async function handleCheckStatus() {
    setChecking(true);
    try {
      const updated = await verifyEmailDomain();
      setDomain(updated);
      showToast(updated.status === 'verified' ? 'Domain verified!' : `Status: ${STATUS_LABEL[updated.status] || updated.status}`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setChecking(false);
    }
  }

  function handleReplacement(e) {
    e.preventDefault();
    startReplacement();
  }

  async function startReplacement(options) {
    setCreating(true);
    try {
      const updated = await replaceEmailDomain(replacementDomain, options);
      setDomain(updated);
      setDnsCheck(null);
      setChanging(false);
      setReplacementDomain('');
      showToast('Replacement registered — your current verified domain remains active');
    } catch (err) {
      handleDomainError(err, () => startReplacement({ confirmExistingMail: true }));
    } finally {
      setCreating(false);
    }
  }

  async function handleCancelReplacement() {
    setCreating(true);
    try {
      setDomain(await cancelEmailDomainReplacement());
      showToast('Replacement canceled — your active domain was not changed');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setCreating(false);
    }
  }

  async function handleRemoveDomain() {
    if (!window.confirm('Remove this branded email domain? GigWorks will immediately return to its shared sending address.')) return;
    setCreating(true);
    try {
      await removeEmailDomain();
      setDomain(null);
      setDnsCheck(null);
      setChanging(false);
      showToast('Email domain removed');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setCreating(false);
    }
  }

  async function handleTestEmail(e) {
    e.preventDefault();
    setTesting(true);
    try {
      const result = await sendEmailDomainTest(testEmail);
      setTestResult(result);
      showToast(result.replyTrackingActive ? 'Test sent — reply and check your Inbox' : 'Test sent — receiving must be configured before testing replies');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setTesting(false);
    }
  }

  async function handleSenderAddress(e) {
    e.preventDefault();
    setSavingSender(true);
    try {
      const updated = await updateEmailSenderAddress(senderLocalPart);
      setDomain(updated);
      setSenderLocalPart(updated.senderLocalPart || 'hello');
      showToast(`Emails will now be sent from ${updated.senderLocalPart}@${updated.domain}`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingSender(false);
    }
  }

  async function handleCopy(value) {
    try {
      await navigator.clipboard.writeText(value);
      showToast('Copied');
    } catch {
      showToast('Could not copy to clipboard', 'error');
    }
  }

  if (loadError) return <div data-testid="settings-email-domain-error-banner" className="text-sm text-red-600">{loadError}</div>;
  const hasPendingReplacement = !!domain?.pendingDomain;
  const setupDomain = hasPendingReplacement ? {
    ...domain,
    domain: domain.pendingDomain,
    isCustomDomain: domain.pendingIsCustomDomain,
    status: domain.pendingStatus || 'pending',
    dnsRecords: domain.pendingDnsRecords || [],
    sendingStatus: domain.pendingSendingStatus || 'pending',
    receivingStatus: domain.pendingReceivingStatus || 'pending',
  } : domain;

  return (
    <div className="max-w-2xl space-y-4">
      <GmailCard />
      <div>
        <h3 className="text-sm font-bold text-slate-700 mb-1">Email Domain</h3>
        <p className="text-sm text-slate-500">
          Connect your own domain to send contractor emails, contracts, invoices, and reminders, and receive emails in your shared GigWorks Inbox. You keep your domain with your current provider.
        </p>
      </div>

      {!domain && <ol className="list-decimal pl-5 space-y-2 text-sm text-slate-600">
        <li>Connect a domain you own, such as <strong>mail.yourcompany.com</strong>.</li>
        <li>Add the displayed DNS records at your domain provider, then check status.</li>
        <li>Choose your sender address and send a test. Reply to it to confirm Inbox works.</li>
      </ol>}
      {testResult?.threadId && <p className="text-sm text-indigo-700 mb-4"><Link to={`/inbox?thread=${encodeURIComponent(testResult.threadId)}`}>Open test conversation →</Link>{!testResult.replyTrackingActive && ' — sending works; receiving still needs configuration.'}</p>}
      {!domain ? (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs font-semibold w-fit">
            <button
              type="button"
              onClick={() => setMode('subdomain')}
              data-testid="settings-email-domain-mode-subdomain-button"
              className={`px-3 py-1.5 ${mode === 'subdomain' ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              {rootDomain} subdomain
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              data-testid="settings-email-domain-mode-custom-button"
              className={`px-3 py-1.5 ${mode === 'custom' ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              Use your own domain
            </button>
          </div>

          {mode === 'subdomain' ? (
            <form onSubmit={handleCreateSubdomain} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Choose a subdomain</label>
                <div className="flex items-center gap-2">
                  <input
                    required
                    value={subdomain}
                    onChange={(e) => setSubdomain(e.target.value)}
                    placeholder="acme"
                    data-testid="settings-email-domain-subdomain-input"
                    className={`${inputClass} max-w-[10rem]`}
                  />
                  <span className="text-sm text-slate-400">.{rootDomain}</span>
                </div>
                <p className="text-xs text-slate-400 mt-1.5">DNS records are set up automatically — no need to touch anything yourself.</p>
              </div>
              <button
                type="submit"
                disabled={creating}
                data-testid="settings-email-domain-create-button"
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                {creating ? 'Setting up…' : 'Set Up Email Domain'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleCreateCustom} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Email domain or subdomain</label>
                <input
                  required
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder="mail.yourcompany.com"
                  data-testid="settings-email-domain-customdomain-input"
                  className={`${inputClass} max-w-[16rem]`}
                />
                <p className="text-xs text-slate-500 mt-1.5">
                  Recommended: use <span className="font-mono">mail.yourcompany.com</span> rather than your main domain. This keeps GigWorks sending separate from your website and existing inboxes.
                </p>
                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                  You will add records, not replace them. Never delete existing website, Google Workspace, Microsoft 365, or other email records.
                </p>
              </div>
              <button
                type="submit"
                disabled={creating}
                data-testid="settings-email-domain-create-custom-button"
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                {creating ? 'Connecting…' : 'Connect my domain'}
              </button>
            </form>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1.5">{hasPendingReplacement ? 'Replacement being verified' : 'Domain'}</div>
              <div className="text-sm font-mono text-slate-700">{setupDomain.domain}</div>
              {hasPendingReplacement && <div className="mt-1 text-xs text-emerald-700">Current sending remains active on <span className="font-mono">{domain.domain}</span></div>}
            </div>
            <Badge color={STATUS_COLOR[setupDomain.status] || '#94a3b8'}>
              <span data-testid="settings-email-domain-status-badge">{STATUS_LABEL[setupDomain.status] || setupDomain.status}</span>
            </Badge>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <CapabilityStatus title="Sending" status={setupDomain.sendingStatus || setupDomain.status} readyText="Authenticated and ready" pendingText="SPF or DKIM still pending" />
            <CapabilityStatus title="Inbox & replies" status={setupDomain.receivingStatus} readyText="Ready to receive emails and replies" pendingText="Inbound routing is not ready" />
          </div>
          {setupDomain.isCustomDomain && !setupDomain.dnsRecords?.some((r) => String(r.value || '').includes('inbound-smtp')) && (
            <div className="rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-sm text-indigo-800">
              <p>This domain needs receiving records before new emails can reach Inbox. Use a dedicated subdomain if your main domain already receives email elsewhere.</p>
              <button type="button" disabled={checking} onClick={handleEnableReceiving} className="mt-2 rounded-lg bg-indigo-600 px-3 py-2 text-white disabled:opacity-50">{checking ? 'Preparing…' : 'Set up Inbox receiving'}</button>
            </div>
          )}
          {domain.lastHealthCheckedAt && <p className="text-[11px] text-slate-400">DNS health last checked {new Date(domain.lastHealthCheckedAt).toLocaleString()}.</p>}

          <form onSubmit={handleSenderAddress} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label className="block text-xs font-semibold text-slate-700">Sender email address</label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                required
                value={senderLocalPart}
                onChange={(event) => setSenderLocalPart(event.target.value.toLowerCase())}
                placeholder="hello"
                aria-label="Sender email name"
                data-testid="settings-email-domain-sender-local-part-input"
                className={`${inputClass} max-w-[12rem] bg-white`}
              />
              <span className="text-sm text-slate-500">@{domain.domain}</span>
              <button type="submit" disabled={savingSender} data-testid="settings-email-domain-save-sender-button" className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {savingSender ? 'Saving…' : 'Save sender'}
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">Contracts, proposals, invoices, reminders, and other business emails will use this recognizable address after the domain is verified.</p>
          </form>

          {(domain.sendingStatus === 'verified' || domain.status === 'verified') && (
            <form onSubmit={handleTestEmail} className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
              <label className="block text-xs font-semibold text-emerald-800">Send a test from {domain.domain}</label>
              <div className="mt-2 flex flex-wrap gap-2">
                <input type="email" required value={testEmail} onChange={(event) => setTestEmail(event.target.value)} placeholder="you@example.com" className={`${inputClass} max-w-sm bg-white`} />
                <button type="submit" disabled={testing} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{testing ? 'Sending…' : 'Send test email'}</button>
              </div>
              <p className="mt-2 text-xs text-emerald-700">When receiving is configured, reply to confirm the conversation appears in Inbox.</p>
            </form>
          )}

          {setupDomain.status !== 'verified' && (
            <>
              <p className="text-xs text-slate-400">
                {setupDomain.isCustomDomain
                  ? 'Add the DNS records below at your domain\'s DNS provider, then check status — propagation can take a few minutes to a few hours.'
                  : 'DNS propagation can take a few minutes to a few hours. Check back or click below to force a recheck.'}
              </p>
              <button
                type="button"
                onClick={handleCheckStatus}
                disabled={checking}
                data-testid="settings-email-domain-check-status-button"
                className="px-4 py-2 rounded-lg border border-indigo-300 text-indigo-600 text-sm font-semibold hover:bg-indigo-50 disabled:opacity-50"
              >
                {checking ? 'Checking…' : 'Check Status'}
              </button>
            </>
          )}

          <div className="space-y-3">
            <button type="button" onClick={handleDnsCheck} disabled={lookingUp} data-testid="settings-email-domain-check-dns-button" className="rounded-lg border border-indigo-300 px-4 py-2 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 disabled:opacity-50">{lookingUp ? 'Looking up…' : 'Check my DNS'}</button>
            {dnsCheck && <ul className="space-y-2" data-testid="settings-email-domain-dns-results">
              {[...dnsCheck.records, dnsCheck.dmarc].map((item) => <li key={`${item.type}-${item.host}`} className={`rounded-lg border p-3 text-xs ${item.result === 'ok' ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
                <p className="font-bold text-slate-800">{item.result === 'ok' ? '✓' : '!'} {item.type} · <span className="break-all font-mono">{item.host}</span></p>
                <p className="mt-1 break-words text-slate-600">{item.message}</p>
                {item.host === `_dmarc.${dnsCheck.domain}` && item.result === 'missing' && <p className="mt-1 break-all text-slate-700">Add a TXT record named <span className="font-mono">{item.host}</span> with the value <span className="font-mono">{item.expected}</span></p>}
              </li>)}
            </ul>}
          </div>

          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            {!hasPendingReplacement && !changing && <button type="button" onClick={() => setChanging(true)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Change domain</button>}
            {hasPendingReplacement && <button type="button" onClick={handleCancelReplacement} disabled={creating} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel replacement</button>}
            <button type="button" onClick={handleRemoveDomain} disabled={creating} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">Remove domain</button>
          </div>

          {changing && (
            <form onSubmit={handleReplacement} className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
              <label className="block text-xs font-semibold text-indigo-800">New sending subdomain</label>
              <div className="mt-2 flex flex-wrap gap-2">
                <input required value={replacementDomain} onChange={(event) => setReplacementDomain(event.target.value)} placeholder="mail.yourcompany.com" className={`${inputClass} max-w-sm bg-white`} />
                <button type="submit" disabled={creating} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{creating ? 'Registering…' : 'Start replacement'}</button>
                <button type="button" onClick={() => setChanging(false)} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
              </div>
              <p className="mt-2 text-xs text-indigo-700">Your current verified domain stays active until this replacement passes verification.</p>
            </form>
          )}

          {Array.isArray(setupDomain.dnsRecords) && setupDomain.dnsRecords.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide">DNS Records {setupDomain.isCustomDomain && '— add these yourself'}</div>
                  <p className="mt-1 text-xs text-slate-500">{setupDomain.dnsRecords.length} record{setupDomain.dnsRecords.length === 1 ? '' : 's'} required. Add every record before checking status.</p>
                </div>
                {setupDomain.isCustomDomain && (
                  <label className="text-xs font-semibold text-slate-500">
                    DNS provider
                    <select value={dnsProvider} onChange={(event) => setDnsProvider(event.target.value)} className="ml-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-normal text-slate-700">
                      {DNS_PROVIDERS.map((provider) => <option key={provider.id} value={provider.id}>{provider.label}</option>)}
                    </select>
                  </label>
                )}
              </div>
              {setupDomain.isCustomDomain && (
                <div className="rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-xs text-indigo-800">
                  <strong>{DNS_PROVIDERS.find((provider) => provider.id === dnsProvider)?.label}:</strong> {DNS_PROVIDER_GUIDANCE[dnsProvider]}
                </div>
              )}
              {setupDomain.isCustomDomain && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Add these alongside your existing records. Do not remove or edit records used by your website or current email provider. If your DNS editor shows the domain twice in its preview, enter only the host portion it expects.
                </div>
              )}
              <div className="space-y-3">
                {setupDomain.dnsRecords.map((record, index) => {
                  const purpose = getDnsRecordPurpose(record);
                  const recordStatus = getDnsRecordStatus(record);
                  return (
                    <section key={`${record.type}-${record.name}-${index}`} className="rounded-xl border border-slate-200 p-4" data-testid="settings-email-domain-record-card">
                      <div className="mb-3 flex items-start justify-between gap-3">
                        <div>
                          <h4 className="text-sm font-bold text-slate-700">{purpose.title}</h4>
                          <p className="mt-0.5 text-xs text-slate-500">{purpose.description}</p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold uppercase ${recordStatus.tone}`}>{recordStatus.label}</span>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <DnsValue label="Type" value={record.type} />
                        <DnsValue label="Host / name" value={record.name} onCopy={setupDomain.isCustomDomain ? handleCopy : null} testId="settings-email-domain-copy-name-button" />
                        <div className="sm:col-span-2">
                          <DnsValue label="Value / destination" value={record.value} onCopy={setupDomain.isCustomDomain ? handleCopy : null} testId="settings-email-domain-copy-record-button" />
                        </div>
                        <DnsValue label="TTL" value={record.ttl ? `${record.ttl} seconds` : 'Automatic or provider default'} />
                        {record.priority !== undefined && record.priority !== null && <DnsValue label="Priority" value={record.priority} />}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
      {confirmDialog}
    </div>
  );
}

function DnsValue({ label, value, onCopy, testId }) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="flex min-h-9 items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
        <span className="break-all font-mono text-xs text-slate-600">{String(value ?? '—')}</span>
        {onCopy && (
          <button type="button" onClick={() => onCopy(String(value ?? ''))} data-testid={testId} className="shrink-0 rounded px-1.5 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-100" aria-label={`Copy ${label.toLowerCase()}`}>
            Copy
          </button>
        )}
      </div>
    </div>
  );
}

function CapabilityStatus({ title, status, readyText, pendingText }) {
  const ready = status === 'verified';
  const failed = status === 'failed';
  const unavailable = status === 'not_configured';
  return (
    <div className={`rounded-xl border p-3 ${ready ? 'border-emerald-200 bg-emerald-50' : failed ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-700">{title}</span>
        <span className={`text-[10px] font-bold uppercase ${ready ? 'text-emerald-700' : failed ? 'text-red-700' : 'text-amber-700'}`}>{ready ? 'Ready' : failed ? 'Attention' : 'Pending'}</span>
      </div>
      <p className="mt-1 text-xs text-slate-600">{ready ? readyText : unavailable ? 'No inbound reply-routing record was found.' : pendingText}</p>
    </div>
  );
}
