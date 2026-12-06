import React from 'react';
import { createPortal } from 'react-dom';
import { trapTabKey } from '../overlayFocus';
import type { Confirmation } from '../../lib/confirmActions';

interface ConfirmSheetProps {
  confirmation: Confirmation;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * The one question the app asks before it erases something it cannot put back: a sheet drawn on
 * the same paper as the rest of the screens, in place of the browser's own blocking pop-up.
 *
 * The safe choice takes focus when the sheet opens, so a stray Enter keeps everything; Escape and
 * a tap on the paper behind the sheet both answer it that same way. The sheet owns the keyboard
 * while it is open, and hands it back to whatever opened it when it closes, like the browser's
 * own question used to.
 */
export function ConfirmSheet({ confirmation, onConfirm, onCancel }: ConfirmSheetProps) {
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const cancelRef = React.useRef<HTMLButtonElement | null>(null);
  // The latest cancel handler, so the key listener is added once rather than on every parent
  // render — a reader's digest or a toast updating behind the sheet must not re-run this setup.
  const onCancelRef = React.useRef(onCancel);
  onCancelRef.current = onCancel;

  React.useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => cancelRef.current?.focus(), 30);
    return () => {
      window.clearTimeout(focusTimer);
      // Back to the button that asked the question, so the next Tab continues from there.
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancelRef.current();
        return;
      }
      trapTabKey(event, panelRef.current);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center bg-[#1c1a17]/45 backdrop-blur-md sm:items-center"
      onClick={onCancel}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-sheet-title"
        aria-describedby="confirm-sheet-body"
        className="no-sideways w-full space-y-4 border border-[#ddd2bc] bg-[#ece4d1] p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md sm:rounded-3xl sm:p-6 sm:pb-6"
        onClick={event => event.stopPropagation()}
      >
        <div className="space-y-1.5">
          <h2 id="confirm-sheet-title" className="text-base font-semibold text-[#1c1a17]">
            {confirmation.title}
          </h2>
          <p id="confirm-sheet-body" className="text-sm leading-relaxed text-[#3f3a33]">
            {confirmation.body}
          </p>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-xl border border-[#c9bc9f] px-4 text-sm font-semibold text-[#1c1a17] transition hover:bg-[#1c1a17]/10"
          >
            {confirmation.cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-11 rounded-xl bg-[#1c1a17] px-4 text-sm font-semibold text-[#f6f1e7] transition hover:bg-[#3a352d]"
          >
            {confirmation.confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
