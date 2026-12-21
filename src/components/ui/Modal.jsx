import { useEffect, useId, useRef, useState } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function Modal({ open, onClose, title, children, widthClass = 'max-w-lg', bodyClassName = 'px-4 py-5 sm:px-6', outerClassName = 'sm:my-8', testId, descriptionId, guardUnsaved = true, zClass = 'z-40' }) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Typing into a field marks the dialog dirty; an accidental dismissal (backdrop click or Escape) then asks first.
  // The ✕ button and the dialog's own Cancel/Save buttons are deliberate, so they close straight away.
  const dirtyRef = useRef(false);
  const guardRef = useRef(guardUnsaved);
  guardRef.current = guardUnsaved;
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const confirmingRef = useRef(false);
  confirmingRef.current = confirmingDiscard;

  function requestDismiss() {
    if (guardRef.current && dirtyRef.current) setConfirmingDiscard(true);
    else onCloseRef.current?.();
  }
  const requestDismissRef = useRef(requestDismiss);
  requestDismissRef.current = requestDismiss;

  function markDirty(event) {
    const el = event.target;
    if (!(el instanceof HTMLElement) || !el.matches('input, textarea, select, [contenteditable="true"]')) return;
    if (el.type === 'search' || el.closest('[data-dirty-ignore]')) return;
    dirtyRef.current = true;
  }
  // Choosing an option (a radio-style button, a pressed toggle, or anything marked data-marks-dirty) is a change
  // too, though no field was typed into.
  function markDirtyOnChoice(event) {
    if (event.target instanceof Element && event.target.closest('[role="radio"], [role="switch"], [aria-pressed], [data-marks-dirty]')) dirtyRef.current = true;
  }
  const titleId = useId();

  useEffect(() => {
    if (!open) return undefined;
    dirtyRef.current = false;
    setConfirmingDiscard(false);
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => {
      const preferred = dialogRef.current?.querySelector('[autofocus]');
      const first = preferred || dialogRef.current?.querySelector(FOCUSABLE);
      (first || dialogRef.current)?.focus();
    });
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (confirmingRef.current) setConfirmingDiscard(false);
        else requestDismissRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
      if (!focusable.length) {
        event.preventDefault();
        dialogRef.current.focus();
      } else if (event.shiftKey && document.activeElement === focusable[0]) {
        event.preventDefault();
        focusable.at(-1).focus();
      } else if (!event.shiftKey && document.activeElement === focusable.at(-1)) {
        event.preventDefault();
        focusable[0].focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div data-testid={testId} className={`fixed inset-0 ${zClass} flex items-start justify-center overflow-hidden p-0 sm:items-center sm:p-4`}>
      <div className="fixed inset-0 bg-slate-900/55" onClick={requestDismiss} aria-hidden="true" />
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} tabIndex={-1} onInput={markDirty} onChange={markDirty} onClick={markDirtyOnChoice} className={`relative flex max-h-[100dvh] w-full flex-col bg-white shadow-xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl ${widthClass} ${outerClassName}`}>
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3 sm:px-6 sm:py-4">
          <h3 id={titleId} className="min-w-0 truncate pr-2 text-lg font-bold text-slate-800">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={!onClose}
            data-testid="modal-close-button"
            className="min-w-11 min-h-11 shrink-0 text-slate-400 hover:text-slate-600 rounded-lg p-2 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        <div className={`min-h-0 overflow-y-auto ${bodyClassName}`}>{children}</div>
        {confirmingDiscard && (
          <div role="alertdialog" aria-label="Discard your changes?" data-testid="modal-discard-prompt" className="absolute inset-0 z-10 flex items-center justify-center bg-white/90 p-6 sm:rounded-2xl">
            <div className="max-w-xs text-center">
              <p className="text-base font-bold text-slate-800">Discard your changes?</p>
              <p className="mt-1 text-sm text-slate-500">What you typed here hasn't been saved.</p>
              <div className="mt-4 flex justify-center gap-2">
                <button type="button" autoFocus onClick={() => setConfirmingDiscard(false)} data-testid="modal-keep-editing-button" className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Keep editing</button>
                <button type="button" onClick={() => { setConfirmingDiscard(false); dirtyRef.current = false; onCloseRef.current?.(); }} data-testid="modal-discard-button" className="min-h-11 rounded-lg px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50">Discard</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
