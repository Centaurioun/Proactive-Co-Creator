/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, type ReactNode } from 'react';

import { ATELIER_BTN_SECONDARY } from '../ui/AtelierPrimitives';

interface AiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  children?: ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const AiSettingsModal: React.FC<AiSettingsModalProps> = ({ isOpen, onClose, children }) => {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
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
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (event.shiftKey) {
          if (active === first || !dialogRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current.contains(active)) {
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-pcc-ink/55 p-2 backdrop-blur-xs dark:bg-pcc-dark-mat/80 sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-settings-title"
        className="pcc-canon-surface max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-4 shadow-2xl sm:p-6"
      >
        <header className="mb-4 flex items-center justify-between gap-3 border-b border-pcc-line pb-3 dark:border-pcc-dark-line">
          <h2 id="ai-settings-title" className="font-display text-lg font-bold text-pcc-ink dark:text-pcc-dark-ink">
            AI settings
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            className={ATELIER_BTN_SECONDARY}
            onClick={onClose}
          >
            Close
          </button>
        </header>
        {children}
      </section>
    </div>
  );
};

export default AiSettingsModal;
