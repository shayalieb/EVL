import { useState } from 'react';
import Modal from './ui/Modal';

// Confirmation card for a proposed assistant write — modeled directly on
// ReviewInquiryModal.jsx's preview-before-commit pattern. Nothing the
// assistant proposes is ever applied until the user clicks Confirm here;
// Dismiss is always safe, it just discards the proposal.
const CONFIRM_LABELS = {
  send_invoice: 'Send invoice',
  send_proposal: 'Send proposal',
  send_contract: 'Send contract',
  void_invoice: 'Void invoice',
  record_invoice_payment: 'Record payment',
  convert_booking_to_event: 'Convert to event',
  resource_delete_resource: 'Delete',
  resource_add_song_links: 'Add links',
};

export default function AssistantActionCard({ pendingAction, onConfirm, onDismiss, confirming }) {
  const [clientChoice, setClientChoice] = useState(null);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalAcknowledged, setLegalAcknowledged] = useState(false);

  const emailPreview = pendingAction.emailPreview;
  const needsClientDecision = pendingAction.type === 'add_client' && (pendingAction.candidates || []).length > 0;
  const confirmDisabled = confirming || (needsClientDecision && !clientChoice);

  const needsLegalReview = pendingAction.requiresLegalAcknowledgement === true;

  function handleConfirmClick() {
    // A contract is a legal document: stop and make the user look at it before anything is sent.
    if (needsLegalReview) { setLegalAcknowledged(false); setLegalOpen(true); return; }
    onConfirm(pendingAction.id, needsClientDecision ? clientChoice : null);
  }

  function handleSendAfterReview() {
    setLegalOpen(false);
    onConfirm(pendingAction.id, null, true);
  }

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-sm" data-testid="assistant-action-card">
      <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-indigo-600">{emailPreview ? 'Review before sending' : 'Review before saving'}</div>
      <div className="font-semibold text-slate-700 mb-2 whitespace-pre-wrap break-words">{pendingAction.description}</div>
      {pendingAction.expiresAt && <p className="mb-3 text-xs text-slate-500">This confirmation expires at {new Date(pendingAction.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>}

      {emailPreview && (
        <ul className="mb-3 max-h-64 space-y-2 overflow-auto">
          {emailPreview.map(({ to, subject, body }) => (
            <li key={to} className="break-words rounded-md border border-slate-200 bg-white p-2">
              <div><strong>To</strong> {to}</div>
              <div><strong>Subject</strong> {subject}</div>
              <p className="mt-2 whitespace-pre-wrap text-slate-700">{body}</p>
            </li>
          ))}
        </ul>
      )}

      {pendingAction.type === 'resource_add_song_links' && (
        <ul className="mb-3 max-h-64 space-y-1 overflow-auto" data-testid="assistant-song-links">
          {(pendingAction.fields?.songs || []).map((song) => (
            <li key={song.itemId} className="flex flex-wrap items-baseline gap-x-3 rounded-md border border-slate-200 bg-white px-2 py-1.5">
              <span className="min-w-0 flex-1 break-words font-semibold text-slate-700">{song.title}</span>
              {song.videoUrl && <a href={song.videoUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-indigo-600 hover:underline">{song.videoFound ? 'Recording' : 'Search YouTube'}</a>}
              {song.sheetUrl && <a href={song.sheetUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-indigo-600 hover:underline">{song.sheetFound ? 'Sheet music' : 'Search sheet music'}</a>}
            </li>
          ))}
        </ul>
      )}

      {needsClientDecision && (
        <fieldset className="mb-3 space-y-1.5">
          <legend className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-1.5">Possible existing client found — compare and choose</legend>
          {pendingAction.candidates.map((c) => (
            <label key={c.id} className="flex cursor-pointer gap-2 rounded-md border border-slate-200 bg-white p-2">
              <input type="radio" name="assistant-client-choice" checked={clientChoice === c.id} onChange={() => setClientChoice(c.id)} />
              <span>
                <span className="block font-semibold text-slate-700">Use {c.firstName} {c.lastName}</span>
                <span className="block text-slate-500">{c.email || 'No email'} · {c.phone || 'No phone'}</span>
              </span>
            </label>
          ))}
          <label className="flex cursor-pointer gap-2 rounded-md border border-slate-200 bg-white p-2">
            <input type="radio" name="assistant-client-choice" checked={clientChoice === 'new'} onChange={() => setClientChoice('new')} />
            <span className="font-semibold text-slate-700">Create a new client — keep this as a separate person</span>
          </label>
        </fieldset>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleConfirmClick}
          disabled={confirmDisabled}
          data-testid="assistant-action-confirm-button"
          className={`px-3 py-1.5 rounded-lg text-white text-xs font-semibold disabled:opacity-60 flex items-center gap-2 ${['void_invoice', 'resource_delete_resource'].includes(pendingAction.type) ? 'bg-red-600 hover:bg-red-700' : 'bg-indigo-600 hover:bg-indigo-700'}`}
        >
          {confirming && <span className="w-3 h-3 rounded-full border-2 border-white/40 border-t-white animate-spin" />}
          {confirming ? 'Working…' : emailPreview ? (emailPreview.length === 1 ? 'Send email' : `Send ${emailPreview.length} emails`) : (CONFIRM_LABELS[pendingAction.type] || 'Confirm')}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          disabled={confirming}
          data-testid="assistant-action-dismiss-button"
          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:bg-slate-100"
        >
          Dismiss
        </button>
      </div>

      <Modal open={legalOpen} guardUnsaved={false} onClose={() => setLegalOpen(false)} title="Review this contract before it goes out" widthClass="max-w-md" testId="assistant-legal-disclosure">
        <div className="space-y-4 text-sm text-slate-600">
          <p>
            A contract is a <strong className="text-slate-800">legal document</strong>. The Assistant will generate it from your saved proposal and your contract template when you confirm, and once it is sent to your client it is binding on your business as written.
          </p>
          <p>
            We recommend you <strong className="text-slate-800">read it in full before sending</strong>. If you have not had an attorney review your contract template, consider doing that too. GigWorks does not provide legal advice.
          </p>
          {pendingAction.bookingId && (
            <a
              href={`/bookings/${pendingAction.bookingId}?tab=contract`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="assistant-legal-review-link"
              className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline"
            >
              Open the booking, proposal and contract template (opens in a new tab) →
            </a>
          )}
          <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700">
            <input type="checkbox" checked={legalAcknowledged} onChange={(event) => setLegalAcknowledged(event.target.checked)} data-testid="assistant-legal-acknowledge-checkbox" className="mt-0.5" />
            <span>I have reviewed this contract, or I accept responsibility for sending it as it is.</span>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setLegalOpen(false)} data-testid="assistant-legal-cancel-button" className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100">Not yet</button>
            <button type="button" onClick={handleSendAfterReview} disabled={!legalAcknowledged} data-testid="assistant-legal-send-button" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50">Send contract</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
