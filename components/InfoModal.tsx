/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';

interface InfoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const InfoModal: React.FC<InfoModalProps> = ({ isOpen, onClose }) => {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="info-modal-title"
    >
      <div
        ref={dialogRef}
        className="relative w-full max-w-lg rounded-xl border border-pcc-line bg-pcc-surface p-6 text-pcc-ink shadow-2xl dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-pcc-line text-pcc-muted transition-colors hover:bg-pcc-mat hover:text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-line dark:text-pcc-dark-muted dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink"
          aria-label="Close about dialog"
        >
          &times;
        </button>

        <div className="mb-5 pr-10">
          <h2
            id="info-modal-title"
            className="font-display text-xl font-bold text-pcc-ink dark:text-pcc-dark-ink pcc-headline-balance"
          >
            Proactive Co-Creator 2.0
          </h2>
          <p className="mt-2 text-xs sm:text-sm leading-relaxed text-pcc-secondary dark:text-pcc-dark-secondary">
            An intelligent, author-controlled narrative workspace uniting long-form prose drafting, worldbuilding visualizations, creative exploration, continuity review, and local-primary backup.
          </p>
        </div>

        <div className="space-y-2.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
          <div className="pcc-reference-surface rounded-lg p-3.5">
            <h3 className="mb-1 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Author Authority &amp; Provenance
            </h3>
            <p className="leading-relaxed">
              AI suggestions are staged proposals inside unreviewed draft trays or the Decision Inbox. Explicit author edits, locks, renames, and exclusions are preserved without automatic overwriting.
            </p>
          </div>
          <div className="pcc-reference-surface rounded-lg p-3.5">
            <h3 className="mb-1 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Local-Primary Persistence &amp; Backups
            </h3>
            <p className="leading-relaxed">
              Projects, confirmed revisions, and creative sessions are saved in browser storage (IndexedDB + localStorage) and can be exported as JSON, Markdown, DOCX, or optional client-encrypted remote snapshots.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default InfoModal;
