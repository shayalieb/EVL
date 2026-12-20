import { useEffect, useState } from 'react';
import Modal from './ui/Modal';
import MoneyInput from './ui/MoneyInput';
import { formatCurrency as currency } from '../lib/format';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const moneyInputClass = 'w-full py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const labelClass = 'block text-xs font-semibold text-slate-500 mb-1';

const METHODS = [
  { value: 'ach', label: 'ACH' },
  { value: 'check', label: 'Check' },
  { value: 'card', label: 'Credit/Debit Card' },
  { value: 'cash', label: 'Cash' },
  { value: 'wire', label: 'Wire' },
  { value: 'venmo', label: 'Venmo' },
  { value: 'zelle', label: 'Zelle' },
  { value: 'other', label: 'Other' },
];

function todayLocalDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Generic "accept a payment" popover — for money that moved outside Stripe
// (ACH, check, card run elsewhere, cash, etc.) and just needs to be
// recorded. Used both for marking a client invoice paid and for paying a
// contractor after a gig; the caller owns what actually happens with the
// collected values via `onAccept` (async — throwing shows the error inline
// and keeps the modal open, same as a failed fetch would).
//
// `overtime` is optional and contractor-only (an invoice has no such
// concept) — when passed, this becomes the primary place to reconcile
// actual overtime hours worked, since that's usually only known once
// you're actually paying the contractor. Editing hours here recomputes
// Amount live; the resolved hours come back to the caller via
// onAccept's `overtimeHours` so it can persist the same override
// ContractorPickerRow's own OT Hours field writes to — one field, two
// convenient places to edit it.
export default function AcceptPaymentModal({ open, title = 'Accept Payment', confirmLabel = 'Accept Payment', amountDue, received, amountLabel = 'Amount due', initialValues, paymentDetails, overtime, onClose, onAccept }) {
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayLocalDate());
  const [method, setMethod] = useState('');
  const [checkNumber, setCheckNumber] = useState('');
  const [memo, setMemo] = useState('');
  const [overtimeHours, setOvertimeHours] = useState('');
  const [error, setError] = useState('');
  const [writeOff, setWriteOff] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setAmount(String(initialValues?.amount ?? amountDue ?? ''));
      setPaymentDate(initialValues?.paymentDate || todayLocalDate());
      setMethod(initialValues?.method || '');
      setCheckNumber(initialValues?.checkNumber || '');
      setMemo(initialValues?.memo || '');
      setOvertimeHours(overtime ? String(overtime.hours || '') : '');
      setError('');
      setWriteOff(false);
    }
    // Only meant to reset when the popover opens, not on every keystroke of
    // its own state or every re-render with a fresh amountDue/initialValues
    // object reference.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  function handleOvertimeHoursChange(value) {
    setOvertimeHours(value);
    // Recomputes Amount for you, same as amountDue's initial suggestion —
    // still just a starting point, Amount stays freely editable afterward.
    if (overtime) setAmount(String(overtime.baseAmount + (Number(value) || 0) * overtime.rate));
  }

  async function handleAccept() {
    if (!(Number(amount) > 0)) {
      setError('Enter an amount greater than $0.');
      return;
    }
    // For a client invoice the amount is only what arrived now, so it can never exceed what is still owed.
    if (received !== undefined && Math.round(Number(amount) * 100) > Math.round(amountDue * 100)) {
      setError(`That is more than the ${currency(amountDue)} still owed. Bill any extra on a new invoice.`);
      return;
    }
    if (!paymentDate) {
      setError('Payment date is required.');
      return;
    }
    if (!method) {
      setError('Select a payment method.');
      return;
    }
    if (method === 'check' && !checkNumber.trim()) {
      setError('Enter the check number.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onAccept({
        amount: Number(amount),
        paymentDate,
        method,
        checkNumber: checkNumber.trim() || undefined,
        memo: memo.trim() || undefined,
        ...(received !== undefined ? { writeOff } : {}),
        ...(overtime ? { overtimeHours: Number(overtimeHours) || 0 } : {}),
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to accept payment');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={submitting ? undefined : onClose} title={title}>
      <div className="space-y-4">
        {error && <div data-testid="accept-payment-error-banner" className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</div>}

        {overtime && (
          <div>
            <label className={labelClass}>Overtime Hours</label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={overtimeHours}
              onChange={(e) => handleOvertimeHoursChange(e.target.value)}
              data-testid="accept-payment-overtime-hours-input"
              className={inputClass}
            />
            <div className="text-xs text-slate-400 mt-1">
              {currency(overtime.baseAmount)} base + {overtimeHours || 0} hrs × {currency(overtime.rate)}/hr
            </div>
          </div>
        )}

        <div>
          <label className={labelClass}>{received !== undefined ? 'Amount received now' : 'Amount'}</label>
          <MoneyInput value={amount} onChange={setAmount} testId="accept-payment-amount-input" className={moneyInputClass} />
          {amountDue !== undefined && <div className="text-xs text-slate-400 mt-1">{amountLabel}: {currency(amountDue)}{received > 0 && ` · ${currency(received)} already received`}</div>}
          {received !== undefined && Number(amount) > 0 && Number(amount) < amountDue && (
            <div className="mt-2 text-xs text-slate-600">
              <p data-testid="accept-payment-remaining-note">{writeOff ? `The remaining ${currency(amountDue - Number(amount))} will be written off and the invoice marked paid.` : `${currency(amountDue - Number(amount))} will still be owed.`}</p>
              <label className="mt-1 flex items-center gap-2">
                <input type="checkbox" checked={writeOff} onChange={(e) => setWriteOff(e.target.checked)} data-testid="accept-payment-write-off-checkbox" />
                Mark paid in full anyway and write off the rest
              </label>
            </div>
          )}
        </div>

        <div>
          <label className={labelClass}>Payment Date</label>
          <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} data-testid="accept-payment-date-input" className={inputClass} />
        </div>

        <div>
          <label className={labelClass}>Payment Method</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {METHODS.filter((m) => paymentDetails || !['venmo', 'zelle'].includes(m.value)).map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setMethod(m.value)}
                data-testid="accept-payment-method-button"
                className={`min-h-11 px-3 py-2 rounded-lg border text-sm font-semibold ${
                  method === m.value ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {(method === 'check' || method === 'venmo' || method === 'zelle') && (
          <div>
            <label className={labelClass}>{method === 'check' ? 'Check Number' : 'Payment destination or confirmation'}</label>
            <input autoFocus value={checkNumber} onChange={(e) => setCheckNumber(e.target.value)} placeholder={method === 'venmo' ? (paymentDetails?.venmoHandle ? `@${paymentDetails.venmoHandle}` : '@username or confirmation') : method === 'zelle' ? (paymentDetails?.zelleContact || 'Email, phone, or confirmation') : ''} data-testid="accept-payment-check-number-input" className={inputClass} />
            {method !== 'check' && <p className="mt-1 text-xs text-slate-400">Send the payment in {method === 'venmo' ? 'Venmo' : 'your bank’s Zelle service'}, then record its confirmation here.</p>}
          </div>
        )}

        <div>
          <label className={labelClass}>Memo</label>
          <textarea
            rows={2}
            placeholder="Optional internal note about this payment"
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            data-testid="accept-payment-memo-textarea"
            className={inputClass}
          />
        </div>

        <div className="sticky -bottom-5 -mx-4 flex justify-end gap-2 border-t border-slate-100 bg-white px-4 pb-1 pt-3 sm:-mx-6 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            data-testid="accept-payment-cancel-button"
            className="min-h-11 px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleAccept}
            disabled={submitting}
            data-testid="accept-payment-accept-button"
            className="min-h-11 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 flex items-center gap-2"
          >
            {submitting && <span className="w-3.5 h-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
