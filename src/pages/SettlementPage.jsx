import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/Toast';
import useConfirm from '../components/ui/useConfirm';
import { formatEventDate } from '../lib/format';
import { BASE_LABELS, closeSettlement, getSettlement, money, reopenSettlement, saveSettlement, summaryRows } from '../lib/settlements';
import { useUnsavedWarning } from '../lib/useUnsavedWarning';
import { generateSettlementPdf } from '../lib/settlementPdf';
import { useAgencyBranding } from '../lib/useAgencyBranding';
import { checkSettlement } from '../lib/ai';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm disabled:bg-slate-50 disabled:text-slate-500';
const card = 'bg-white rounded-xl border border-slate-200 p-5 mb-4';

const toForm = ({ figures, bandFeeOverride, note }) => ({ commissionRate: String(figures.commission.rate), commissionBase: figures.commission.base, bandFee: bandFeeOverride === null ? '' : String(bandFeeOverride), note });

export default function SettlementPage() {
  const { eventId } = useParams();
  const { can, currentUser } = useAuth();
  const { showToast } = useToast();
  const [askConfirm, confirmDialog] = useConfirm();
  const [settlement, setSettlement] = useState(null);
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [makeDefault, setMakeDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [findings, setFindings] = useState(null);
  const [checking, setChecking] = useState(false);

  const businessInfo = useAgencyBranding(settlement?.groupId, currentUser?.businessInfo, currentUser?.planTier === 'agency');

  const apply = useCallback((data) => {
    setSettlement(data.settlement);
    setForm(toForm(data.settlement));
    setSaved(toForm(data.settlement));
    setError('');
  }, []);

  useEffect(() => { getSettlement(eventId).then(apply).catch((err) => setError(err.message)); }, [eventId, apply]);

  useUnsavedWarning(!!form && (makeDefault || JSON.stringify(form) !== JSON.stringify(saved)), 'You have unsaved settlement changes. Leave without saving?');

  if (error && !settlement) return <p role="alert" className="text-sm text-red-600">{error}</p>;
  if (!settlement || !form) return <p className="text-sm text-slate-400">Loading…</p>;

  const { figures } = settlement;
  const closed = settlement.status === 'closed';
  const dirty = makeDefault || JSON.stringify(form) !== JSON.stringify(saved);
  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  async function run(action, message) {
    setBusy(true);
    try {
      apply(await action());
      setMakeDefault(false);
      showToast(message);
    } catch (err) {
      showToast(err.message || 'Something went wrong', 'error');
    } finally {
      setBusy(false);
    }
  }

  const save = () => run(() => saveSettlement(eventId, { ...form, commissionRate: Number(form.commissionRate), makeDefault }), 'Settlement saved');
  const exportPdf = () => generateSettlementPdf({ settlement, businessInfo }).catch((err) => showToast(err.message || 'Could not create the PDF', 'error'));

  return (
    <div className="max-w-3xl mx-auto" data-testid="settlement-page">
      {confirmDialog}
      <Link to="/settlements" className="text-xs font-semibold text-slate-400 hover:text-slate-600">&larr; All settlements</Link>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-1 mb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800">{figures.eventName || 'Untitled event'}</h1>
          <p className="text-xs text-slate-400">{figures.eventDate ? formatEventDate(figures.eventDate) : 'No date'}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={exportPdf} disabled={dirty} title={dirty ? 'Save your changes first' : undefined} data-testid="settlement-pdf-button" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold disabled:opacity-40">Download PDF</button>
          {closed
            ? <button type="button" disabled={busy} onClick={() => askConfirm({ title: 'Reopen this gig?', description: 'The locked figures are discarded and calculated again from the event and its invoices.', confirmLabel: 'Reopen', onConfirm: () => run(() => reopenSettlement(eventId), 'Gig reopened') })} data-testid="settlement-reopen-button" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold">Reopen</button>
            : <button type="button" disabled={busy || dirty || figures.blockers.length > 0} title={dirty ? 'Save your changes first' : undefined} onClick={() => askConfirm({ title: 'Close out this gig?', description: figures.warnings.length ? `Still outstanding: ${figures.warnings.join(' ')} The figures will be locked as they are now.` : 'The figures will be locked as they are now.', confirmLabel: 'Close out', onConfirm: () => run(() => closeSettlement(eventId), 'Gig closed') })} data-testid="settlement-close-button" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold disabled:opacity-40">Close out gig</button>}
        </div>
      </div>

      {closed && <p data-testid="settlement-closed-banner" className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-800 mb-4">Closed {new Date(settlement.closedAt).toLocaleString('en-US')} by {settlement.closedByName}. These figures are locked.</p>}
      {settlement.changedSinceClose && <p data-testid="settlement-changed-banner" className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800 mb-4">The event or its invoices changed after this gig was closed. Reopen it to bring the figures up to date.</p>}
      {!closed && (
        <div className="mb-3">
          <button type="button" disabled={checking || dirty} title={dirty ? 'Save your changes first' : undefined} data-testid="settlement-ai-check" onClick={async () => {
            setChecking(true); setError('');
            try { setFindings(await checkSettlement(eventId)); } catch (err) { setError(err.message); } finally { setChecking(false); }
          }} className="px-3 py-1.5 rounded-lg border border-indigo-300 text-xs font-semibold text-indigo-700 disabled:opacity-40">{checking ? 'Checking…' : '✨ Check with AI'}</button>
          {findings && (
            <ul data-testid="settlement-ai-findings" className="mt-2 space-y-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-slate-700">
              {findings.length === 0 && <li>Nothing else stood out. This is a second look, not an audit.</li>}
              {findings.map((item) => <li key={item.text}><span className="font-semibold">{item.severity === 'problem' ? 'Problem: ' : 'Check: '}</span>{item.text}</li>)}
            </ul>
          )}
        </div>
      )}
      {!closed && figures.blockers.map((text) => <p key={text} className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700 mb-2">{text}</p>)}
      {!closed && figures.warnings.length > 0 && <ul className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800 mb-4 list-disc list-inside">{figures.warnings.map((text) => <li key={text}>{text}</li>)}</ul>}

      <div className={card}>
        <dl>
          {summaryRows(figures).map(([label, value, strong]) => (
            <div key={label} className={`flex justify-between gap-4 py-1.5 text-sm border-b border-slate-100 last:border-0 ${strong ? 'font-bold text-slate-800' : 'text-slate-600'}`}>
              <dt>{label}</dt>
              <dd data-testid={label === 'Left for the business' ? 'settlement-net' : undefined} className="tabular-nums">{money(value)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className={card}>
        <h2 className="text-sm font-bold text-slate-700 mb-3">Commission and fee</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <label className="text-xs font-semibold text-slate-500">Commission %
            <input type="number" min="0" max="100" step="0.5" value={form.commissionRate} onChange={set('commissionRate')} disabled={closed} data-testid="settlement-rate-input" className={`${inputClass} mt-1`} />
          </label>
          <label className="text-xs font-semibold text-slate-500">Taken on
            <select value={form.commissionBase} onChange={set('commissionBase')} disabled={closed} data-testid="settlement-base-select" className={`${inputClass} mt-1`}>
              {Object.entries(BASE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-500">Band fee override
            <input type="number" min="0" step="0.01" value={form.bandFee} onChange={set('bandFee')} disabled={closed} placeholder="From the signed contract" data-testid="settlement-bandfee-input" className={`${inputClass} mt-1`} />
          </label>
        </div>
        <label className="block text-xs font-semibold text-slate-500 mt-3">Notes
          <textarea rows={2} value={form.note} onChange={set('note')} disabled={closed} className={`${inputClass} mt-1`} />
        </label>
        {!closed && (
          <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
            {can('manageSettings')
              ? <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} data-testid="settlement-default-checkbox" />Use this commission for new settlements</label>
              : <span />}
            <button type="button" onClick={save} disabled={busy || !dirty} data-testid="settlement-save-button" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold disabled:opacity-40">Save</button>
          </div>
        )}
      </div>

      {figures.musicians.length > 0 && (
        <div className={`${card} overflow-x-auto`}>
          <h2 className="text-sm font-bold text-slate-700 mb-2">Musicians</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-400"><th className="py-1">Name</th><th>Tier</th><th className="text-right">Fee</th><th className="text-right">Overtime</th><th className="text-right">Total</th><th className="text-right">Paid</th></tr></thead>
            <tbody>
              {figures.musicians.map((row, index) => (
                <tr key={`${row.name}-${index}`} className="border-t border-slate-100" data-testid="settlement-musician-row">
                  <td className="py-1.5">{row.name}</td><td>{row.tier}</td><td className="text-right tabular-nums">{money(row.fee)}</td><td className="text-right tabular-nums">{money(row.overtime)}</td><td className="text-right tabular-nums font-semibold">{money(row.total)}</td><td className="text-right tabular-nums">{row.isPaid ? money(row.paid) : 'Not paid'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {figures.expenses.length > 0 && (
        <div className={card}>
          <h2 className="text-sm font-bold text-slate-700 mb-2">Expenses</h2>
          {figures.expenses.map((row, index) => (
            <div key={`${row.description}-${index}`} className="flex justify-between py-1.5 text-sm border-t border-slate-100"><span>{row.description}{row.isPaid ? '' : ' (not paid)'}</span><span className="tabular-nums">{money(row.amount)}</span></div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-400">Fees, overtime and payments are edited on the event and its invoices. Money is paid outside the app and recorded there.</p>
    </div>
  );
}
