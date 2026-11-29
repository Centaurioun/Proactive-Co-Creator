/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import type { buildReviewDiffModel } from '../../lib/projectController';
import type {
  ConsistencyIssue,
  CreativeProject,
  DecisionItem,
  GenerationMode,
} from '../../shared/types';
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  AtelierAsyncBanner,
} from '../ui/AtelierPrimitives';

export interface ReviewDiffModalProps {
  isOpen: boolean;
  activeProject: CreativeProject;
  mode: GenerationMode;
  pendingDecisions: DecisionItem[];
  stagedDecisionDrafts: Record<string, string>;
  reviewDiffModel: ReturnType<typeof buildReviewDiffModel>;
  consistencyIssues: ConsistencyIssue[];
  onClose: () => void;
  onApplyDecisions: (
    decisionIds: string[],
    action: 'accept' | 'reject',
    draftValues?: Record<string, string>
  ) => void;
  onRestoreRevision: (revisionId: string) => void;
  onOpenStoryBible: () => void;
}

const ReviewDiffModal: React.FC<ReviewDiffModalProps> = ({
  isOpen,
  activeProject,
  mode,
  pendingDecisions,
  stagedDecisionDrafts,
  reviewDiffModel,
  consistencyIssues,
  onClose,
  onApplyDecisions,
  onRestoreRevision,
  onOpenStoryBible,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    const handleModalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (active === last || !dialogRef.current.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleModalKeyDown);
    return () => window.removeEventListener('keydown', handleModalKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  const pendingDecisionCount = pendingDecisions.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Review Plan and Prompt Changes"
      className="fixed inset-0 z-[1900] flex items-center justify-center bg-pcc-ink/55 p-4 backdrop-blur-xs dark:bg-pcc-dark-mat/80"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="pcc-canon-surface flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pcc-line px-5 py-3.5 dark:border-pcc-dark-line">
          <div>
            <h2 className="font-display text-base font-bold text-pcc-ink dark:text-pcc-dark-ink">
              Review Story Plan, Pending Decisions &amp; Prompt Diff
            </h2>
            <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">
              Project Revision #{activeProject.revision} · {pendingDecisionCount} pending inbox item(s) ·{' '}
              {reviewDiffModel.items.length} staged before/after change(s) ·{' '}
              {consistencyIssues.length} consistency warning(s)
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className={ATELIER_BTN_SECONDARY}
          >
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Structured Before -> After Diff Table (U-01 / IA-17) */}
          <div className="space-y-2.5 rounded-xl border border-pcc-line bg-pcc-canvas/60 p-3.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/60">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-pcc-ink dark:text-pcc-dark-ink">
                Before &rarr; After Impact of Pending Decisions &amp; Staged Batch Edits ({reviewDiffModel.items.length})
              </h3>
              {pendingDecisionCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onApplyDecisions(
                      pendingDecisions.map((d) => d.id),
                      'accept',
                      stagedDecisionDrafts
                    )
                  }
                  className={ATELIER_BTN_PRIMARY}
                >
                  Accept All Pending ({pendingDecisionCount})
                </button>
              )}
            </div>

            {reviewDiffModel.hasStaleBatch && (
              <AtelierAsyncBanner
                tone="belief"
                role="alert"
                phaseLabel="Stale staged batch preview detected"
                detail="The project revision changed after this batch preview was created, so it is excluded from the projected prompt until you click Re-preview in the Decision Inbox."
              />
            )}

            {reviewDiffModel.items.length === 0 ? (
              <p className="text-pcc-muted dark:text-pcc-dark-muted">
                No pending decisions or staged batch edits. All current plan items are committed.
              </p>
            ) : (
              <div data-testid="review-diff-list" className="max-h-48 space-y-1.5 overflow-y-auto">
                {reviewDiffModel.items.map((diff) => {
                  const matchingDecision = pendingDecisions.find(
                    (d) => d.id === diff.id || `diff_${d.id}` === diff.id
                  );
                  return (
                    <div
                      key={diff.id}
                      data-diff-source={diff.source}
                      className="pcc-canon-surface flex flex-wrap items-center justify-between gap-2 rounded-lg p-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                          <span className="font-semibold uppercase tracking-wider">
                            {diff.category}
                          </span>
                          <span aria-hidden="true">&middot;</span>
                          <span className="truncate font-medium text-pcc-ink dark:text-pcc-dark-ink">
                            {diff.targetLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                          <span className="rounded border border-pcc-danger-ink/30 bg-pcc-danger px-1.5 py-0.5 text-pcc-danger-ink line-through dark:border-pcc-dark-danger-ink/30 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink">
                            Before: {diff.beforeValue}
                          </span>
                          <span aria-hidden="true" className="text-pcc-muted dark:text-pcc-dark-muted">
                            &rarr;
                          </span>
                          <span className="rounded border border-pcc-evidence-ink/30 bg-pcc-evidence px-1.5 py-0.5 font-semibold text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/30 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink">
                            After: {diff.afterValue}
                          </span>
                        </div>
                        {diff.conflictWarning && (
                          <p className="pt-0.5 text-[11px] font-medium text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                            {diff.conflictWarning}
                          </p>
                        )}
                      </div>

                      {matchingDecision && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onApplyDecisions([matchingDecision.id], 'accept', stagedDecisionDrafts)
                            }
                            className={ATELIER_BTN_PRIMARY}
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => onApplyDecisions([matchingDecision.id], 'reject')}
                            className={ATELIER_BTN_DANGER}
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Revisions Summary */}
          <div className="space-y-2 rounded-xl border border-pcc-line p-3.5 dark:border-pcc-dark-line">
            <h3 className="font-bold text-pcc-ink dark:text-pcc-dark-ink">
              Recent Plan Revisions ({activeProject.revisions.length})
            </h3>
            <div className="max-h-36 space-y-1.5 overflow-y-auto">
              {activeProject.revisions.slice(0, 5).map((rev, idx) => (
                <div
                  key={rev.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-pcc-line bg-pcc-canvas/50 p-2 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/50"
                >
                  <div>
                    <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink pcc-tabular">
                      Rev #{rev.revisionNumber ?? activeProject.revisions.length - idx}: {rev.label}
                    </span>
                    <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">{rev.summary}</p>
                  </div>
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => onRestoreRevision(rev.id)}
                      className={`${ATELIER_BTN_SECONDARY} shrink-0`}
                    >
                      Restore
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Synthesized Prompt Before vs After Diff Preview */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <h3 className="font-bold text-pcc-ink dark:text-pcc-dark-ink">
                Current Committed Prompt ({mode === 'story' ? 'Story Mode' : 'Image Mode'})
              </h3>
              <pre className="pcc-reference-surface max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg p-3 font-mono text-xs leading-relaxed">
                {reviewDiffModel.beforePrompt}
              </pre>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-bold text-pcc-ink dark:text-pcc-dark-ink">
                Projected Prompt After Accepting Staged Changes
              </h3>
              <pre
                data-testid="review-projected-prompt"
                className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-pcc-evidence-ink/35 bg-pcc-evidence p-3 font-mono text-xs leading-relaxed text-pcc-ink dark:border-pcc-dark-evidence-ink/35 dark:bg-pcc-dark-evidence dark:text-pcc-dark-ink"
              >
                {reviewDiffModel.afterPrompt}
              </pre>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-pcc-line px-5 py-3 dark:border-pcc-dark-line">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenStoryBible();
            }}
            className={ATELIER_BTN_SECONDARY}
          >
            Open Story Bible
          </button>
          <button
            type="button"
            onClick={onClose}
            className={ATELIER_BTN_PRIMARY}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReviewDiffModal;
