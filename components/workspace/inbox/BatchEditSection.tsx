/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { BatchCommitResult, BatchEditProposalResult } from '../../../shared/types';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_QUIET,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
} from '../../ui/AtelierPrimitives';

interface BatchEditSectionProps {
  batchInstruction: string;
  setBatchInstruction: (val: string) => void;
  batchPreview: BatchEditProposalResult | null;
  setBatchPreview: (val: BatchEditProposalResult | null) => void;
  batchError: string | null;
  setBatchError: (val: string | null) => void;
  lastFailedReason: Extract<BatchCommitResult, { ok: false }>['reason'] | null;
  setLastFailedReason: (val: Extract<BatchCommitResult, { ok: false }>['reason'] | null) => void;
  acknowledgeUnhandledClauses: boolean;
  setAcknowledgeUnhandledClauses: (val: boolean) => void;
  isBatchLoading: boolean;
  isPreviewStale: boolean;
  onRunBatchPreview: (e: React.FormEvent) => void;
  onRunBatchPreviewForText: (text: string) => Promise<void>;
  onDismissBatchPreview: () => void;
  onToggleOperationSelection: (opId: string) => void;
  onCommitBatchOperations: () => void;
}

export const BatchEditSection: React.FC<BatchEditSectionProps> = ({
  batchInstruction,
  setBatchInstruction,
  batchPreview,
  batchError,
  lastFailedReason,
  acknowledgeUnhandledClauses,
  setAcknowledgeUnhandledClauses,
  isBatchLoading,
  isPreviewStale,
  onRunBatchPreview,
  onRunBatchPreviewForText,
  onDismissBatchPreview,
  onToggleOperationSelection,
  onCommitBatchOperations,
}) => (
  <div className="p-3 border-b border-pcc-line dark:border-pcc-dark-line bg-pcc-mat dark:bg-pcc-dark-mat flex-shrink-0">
    <form onSubmit={onRunBatchPreview} className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label
          htmlFor="nl-batch-input"
          className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink"
        >
          Natural-Language Batch Edit
        </label>
        <button
          type="button"
          onClick={() =>
            setBatchInstruction(
              'Make all the animal guests elderly, but keep the cat young. The party should be mysterious rather than cheerful.'
            )
          }
          className="text-[11px] font-medium text-pcc-action dark:text-pcc-dark-action hover:underline whitespace-nowrap"
        >
          Try sample batch
        </button>
      </div>
      <div className="flex gap-1.5">
        <input
          id="nl-batch-input"
          type="text"
          value={batchInstruction}
          onChange={(e) => setBatchInstruction(e.target.value)}
          placeholder="e.g. Make all animal guests elderly, keep the cat young..."
          className={`${ATELIER_INPUT} flex-1 min-w-0 py-1.5 text-xs`}
        />
        <button
          type="submit"
          disabled={isBatchLoading || !batchInstruction.trim()}
          className={ATELIER_BTN_PRIMARY}
        >
          {isBatchLoading ? 'Parsing...' : 'Preview'}
        </button>
      </div>
    </form>

    {batchError && (
      <p className="mt-2 text-xs text-pcc-danger-ink dark:text-pcc-dark-danger-ink" role="alert">
        {batchError}
      </p>
    )}

    {batchPreview && (
      <div
        role="region"
        aria-label="Batch edit preview"
        className="mt-2.5 p-3 rounded-xl pcc-draft-surface space-y-2.5"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Proposed Batch Operations ({batchPreview.operations.filter((o) => o.selected).length}/
            {batchPreview.operations.length})
          </span>
          <button
            type="button"
            onClick={onDismissBatchPreview}
            className="text-xs text-pcc-muted hover:text-pcc-ink dark:text-pcc-dark-muted dark:hover:text-pcc-dark-ink"
          >
            Dismiss
          </button>
        </div>

        {(isPreviewStale ||
          lastFailedReason === 'STALE_REVISION' ||
          lastFailedReason === 'WRONG_PROJECT') && (
          <div
            role="alert"
            className="p-2.5 rounded-lg bg-pcc-stale dark:bg-pcc-dark-stale border border-pcc-stale-ink/35 dark:border-pcc-dark-stale-ink/35 text-xs text-pcc-stale-ink dark:text-pcc-dark-stale-ink flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              This preview was generated for an older project or revision. Re-preview against the current Story Bible before applying.
            </span>
            <button
              type="button"
              onClick={() => void onRunBatchPreviewForText(batchInstruction || batchPreview.instruction)}
              className={ATELIER_BTN_SECONDARY}
            >
              Re-preview for Current Project
            </button>
          </div>
        )}

        {batchPreview.ambiguities.length > 0 && (
          <div className="p-2.5 rounded-lg bg-pcc-stale dark:bg-pcc-dark-stale border border-pcc-stale-ink/35 dark:border-pcc-dark-stale-ink/35 text-xs text-pcc-stale-ink dark:text-pcc-dark-stale-ink space-y-1">
            <p className="font-semibold">Clarification Needed for Ambiguous Reference:</p>
            {batchPreview.ambiguities.map((amb, idx) => (
              <div key={idx}>
                <p>{amb.clarifyingQuestion}</p>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {amb.candidates.map((cand) => (
                    <button
                      key={cand}
                      type="button"
                      onClick={() => {
                        const resolvedText = batchInstruction.replace(
                          /\b(him|her|them|his|hers)\b/i,
                          `the ${cand}`
                        );
                        setBatchInstruction(resolvedText);
                        void onRunBatchPreviewForText(resolvedText);
                      }}
                      className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2 py-0.5 text-[11px]`}
                    >
                      Apply to {cand}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {batchPreview.unhandledClauses && batchPreview.unhandledClauses.length > 0 && (
          <div
            role="alert"
            className="p-2.5 rounded-lg bg-pcc-stale dark:bg-pcc-dark-stale border border-pcc-stale-ink/35 dark:border-pcc-dark-stale-ink/35 text-xs text-pcc-stale-ink dark:text-pcc-dark-stale-ink space-y-1.5"
          >
            <p className="font-semibold">
              Unhandled Instruction Clause ({batchPreview.unhandledClauses.length}):
            </p>
            <ul className="list-disc pl-4 space-y-0.5">
              {batchPreview.unhandledClauses.map((clause, idx) => (
                <li key={idx}>&ldquo;{clause}&rdquo;</li>
              ))}
            </ul>
            {batchPreview.operations.length > 0 && (
              <label className="flex items-center gap-2 pt-1 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={acknowledgeUnhandledClauses}
                  onChange={(e) => setAcknowledgeUnhandledClauses(e.target.checked)}
                  className="rounded border-pcc-control focus:ring-pcc-focus dark:border-pcc-dark-control"
                />
                <span>Apply parsed operations only and skip unhandled clauses</span>
              </label>
            )}
          </div>
        )}

        {batchPreview.warnings.length > 0 && (
          <div className="p-2 rounded-lg bg-pcc-danger dark:bg-pcc-dark-danger border border-pcc-danger-ink/35 dark:border-pcc-dark-danger-ink/35 text-xs text-pcc-danger-ink dark:text-pcc-dark-danger-ink">
            {batchPreview.warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        )}

        {batchPreview.operations.length > 0 ? (
          <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
            {batchPreview.operations.map((op) => (
              <label
                key={op.id}
                className="flex items-start gap-2 text-xs p-1.5 rounded-md hover:bg-pcc-mat dark:hover:bg-pcc-dark-mat cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={op.selected}
                  onChange={() => onToggleOperationSelection(op.id)}
                  className="mt-0.5 rounded border-pcc-control focus:ring-pcc-focus dark:border-pcc-dark-control"
                />
                <div className="flex-1 min-w-0">
                  <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink block">
                    {op.summary}
                  </span>
                  {op.destructive && (
                    <span className="text-[11px] text-pcc-danger-ink dark:text-pcc-dark-danger-ink">
                      Destructive operation — requires confirmation
                    </span>
                  )}
                </div>
              </label>
            ))}
          </div>
        ) : (
          batchPreview.ambiguities.length === 0 && (
            <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
              No structured operations matched. Try naming an entity, group (&ldquo;all animal guests&rdquo;), or story setting.
            </p>
          )
        )}

        {batchPreview.operations.length > 0 && (
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onDismissBatchPreview}
              className={ATELIER_BTN_QUIET}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onCommitBatchOperations}
              disabled={
                isPreviewStale ||
                batchPreview.operations.every((o) => !o.selected) ||
                ((batchPreview.unhandledClauses?.length ?? 0) > 0 && !acknowledgeUnhandledClauses)
              }
              className={ATELIER_BTN_PRIMARY}
            >
              Apply Approved Batch ({batchPreview.operations.filter((o) => o.selected).length})
            </button>
          </div>
        )}
      </div>
    )}
  </div>
);
