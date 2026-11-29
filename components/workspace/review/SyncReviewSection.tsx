/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { CreativeProject } from '../../../shared/types';
import type { SyncManuscriptPatch, SyncModelProposal } from '../../../shared/narrativeAiSchemas';
import type { ClientBudgetDisclosure } from '../../../lib/narrative/aiBudgetClient';
import { validateManuscriptPatchBinding } from '../../../lib/narrative/sync/syncProposals';
import {
  isProposalReviewContextCurrent,
  type ProposalReviewContext,
} from './proposalReviewContext';
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_SELECT,
  AtelierAsyncBanner,
  AtelierStatusBadge,
} from '../../ui/AtelierPrimitives';

export interface SyncReviewResultState {
  context: ProposalReviewContext;
  direction: 'manuscript-to-model' | 'model-to-manuscript';
  coverageNote: string;
  modelProposals: SyncModelProposal[];
  manuscriptPatches: SyncManuscriptPatch[];
}

interface SyncReviewSectionProps {
  project: CreativeProject;
  sectionCount: number;
  aiConfigured: boolean;
  syncFreshness: { statusLabel: string; coverageNote: string };
  syncDirection: 'manuscript-to-model' | 'model-to-manuscript';
  setSyncDirection: (direction: 'manuscript-to-model' | 'model-to-manuscript') => void;
  syncSegmentIndex?: number;
  setSyncSegmentIndex?: (index: number) => void;
  syncSegmentCount?: number;
  syncCoverageSummary?: string;
  syncBudget: ClientBudgetDisclosure;
  syncBusy: boolean;
  syncError: string;
  setSyncError: (msg: string) => void;
  syncMessage: string;
  setSyncMessage: (msg: string) => void;
  syncResult: SyncReviewResultState | null;
  onRunSyncAnalysis: () => void;
  onCancelSyncAnalysis?: () => void;
  onApplyModelSyncProposal?: (
    proposal: SyncModelProposal,
    expectedBaseRevision: number
  ) => Promise<{ ok: boolean; message: string }>;
  onApplyManuscriptSyncPatch?: (
    patch: SyncManuscriptPatch,
    expectedBaseRevision: number,
    expectedManuscriptVersionId?: string
  ) => Promise<{ ok: boolean; message: string }>;
  checkpointedRunPanel?: React.ReactNode;
}

export const SyncReviewSection: React.FC<SyncReviewSectionProps> = ({
  project,
  sectionCount,
  aiConfigured,
  syncFreshness,
  syncDirection,
  setSyncDirection,
  syncSegmentIndex = 0,
  setSyncSegmentIndex,
  syncSegmentCount = 1,
  syncCoverageSummary,
  syncBudget,
  syncBusy,
  syncError,
  setSyncError,
  syncMessage,
  setSyncMessage,
  syncResult,
  onRunSyncAnalysis,
  onCancelSyncAnalysis,
  onApplyModelSyncProposal,
  onApplyManuscriptSyncPatch,
  checkpointedRunPanel,
}) => {
  const syncResultStale = Boolean(
    syncResult && !isProposalReviewContextCurrent(project, syncResult.context)
  );

  return (
    <section aria-labelledby="sync-heading" className="pcc-canon-surface space-y-3 rounded-xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="sync-heading" className="text-base font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Manuscript ↔ Model Sync (Reviewable Proposals)
          </h2>
          <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
            {syncFreshness.statusLabel} · {syncFreshness.coverageNote}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-pcc-ink dark:text-pcc-dark-ink">
        <label className="flex items-center gap-1.5">
          <input
            type="radio"
            name="sync-direction"
            checked={syncDirection === 'manuscript-to-model'}
            onChange={() => setSyncDirection('manuscript-to-model')}
          />
          Manuscript → Model (Analyze Changes)
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="radio"
            name="sync-direction"
            checked={syncDirection === 'model-to-manuscript'}
            onChange={() => setSyncDirection('model-to-manuscript')}
          />
          Model → Manuscript (Sync Manuscript Patches)
        </label>
      </div>
      {syncCoverageSummary && (
        <p className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
          Coverage: {syncCoverageSummary}
        </p>
      )}
      <p className="text-[11px] pcc-tabular text-pcc-muted dark:text-pcc-dark-muted">
        Preflight: {syncBudget.inputChars.toLocaleString()} / {syncBudget.maxInputChars.toLocaleString()} chars · ~{syncBudget.estimatedInputTokens.toLocaleString()} / {syncBudget.maxInputTokens.toLocaleString()} est. tokens. Omitted facts in one scene never auto-delete canonical facts.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {syncSegmentCount > 1 && setSyncSegmentIndex && (
          <select
            aria-label="Select sync segment"
            value={syncSegmentIndex}
            onChange={(e) => setSyncSegmentIndex(Number(e.target.value))}
            className={`${ATELIER_SELECT} py-1 text-xs`}
          >
            {Array.from({ length: syncSegmentCount }, (_, i) => (
              <option key={i} value={i}>Segment {i + 1} of {syncSegmentCount}</option>
            ))}
          </select>
        )}
        <button
          type="button"
          disabled={syncBusy || !aiConfigured || !syncBudget.withinLimit || sectionCount === 0}
          onClick={onRunSyncAnalysis}
          className={ATELIER_BTN_PRIMARY}
        >
          {syncBusy
            ? 'Analyzing sync proposals…'
            : syncDirection === 'manuscript-to-model'
              ? syncSegmentCount > 1
                ? `Analyze Segment ${syncSegmentIndex + 1}/${syncSegmentCount} Changes`
                : 'Analyze Manuscript Changes'
              : syncSegmentCount > 1
                ? `Generate Segment ${syncSegmentIndex + 1}/${syncSegmentCount} Patches`
                : 'Generate Scoped Manuscript Patches'}
        </button>
        {syncBusy && onCancelSyncAnalysis && (
          <button
            type="button"
            onClick={onCancelSyncAnalysis}
            className={ATELIER_BTN_DANGER}
          >
            Cancel
          </button>
        )}
      </div>
      {syncError && <AtelierAsyncBanner tone="danger" role="alert" phaseLabel={syncError} />}
      {syncMessage && <AtelierAsyncBanner tone="canon" phaseLabel={syncMessage} />}

      {checkpointedRunPanel}

      {syncResult && (
        <div className="space-y-3 pt-2 text-xs">
          {syncResultStale && (
            <AtelierAsyncBanner
              tone="belief"
              role="alert"
              phaseLabel="Sync result is stale"
              detail={`Project or manuscript content changed since sync ran (base r${syncResult.context.baseRevision} → current r${project.revision}). These proposals remain visible for provenance but cannot be applied. Re-run sync to create proposals for the current revision.`}
            />
          )}
          {syncResult.modelProposals.map((prop) => (
            <article key={prop.id} className="space-y-2 rounded-lg border border-pcc-line bg-pcc-canvas/50 p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{prop.title}</h4>
                <AtelierStatusBadge tone="neutral" label={prop.kind.replace(/_/g, ' ')} />
              </div>
              <p className="text-pcc-secondary dark:text-pcc-dark-secondary">{prop.rationale}</p>
              <blockquote className="pcc-reference-surface pcc-editorial rounded-md p-2.5 text-sm">
                {prop.evidenceQuote}
              </blockquote>
              <p className="font-mono text-[11px] text-pcc-ink dark:text-pcc-dark-ink">
                Proposed: {prop.proposedValue}
              </p>
              {prop.kind !== 'ambiguity' && onApplyModelSyncProposal && (
                <button
                  type="button"
                  disabled={syncResultStale}
                  onClick={async () => {
                    const res = await onApplyModelSyncProposal(prop, syncResult.context.baseRevision);
                    setSyncMessage(res.ok ? res.message : '');
                    setSyncError(res.ok ? '' : res.message);
                  }}
                  className={ATELIER_BTN_PRIMARY}
                >
                  Accept Model Update
                </button>
              )}
            </article>
          ))}
          {syncResult.manuscriptPatches.map((patch) => {
            const binding = validateManuscriptPatchBinding(project, patch);
            return (
              <article key={patch.id} className="space-y-2 rounded-lg border border-pcc-line bg-pcc-canvas/50 p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {patch.sectionTitle} · {patch.linkedModelChange}
                  </h4>
                  <AtelierStatusBadge
                    tone={binding.ok ? 'canon' : 'belief'}
                    label={binding.ok ? 'Exact match verified' : 'Stale / ambiguous'}
                  />
                </div>
                <p className="text-pcc-secondary dark:text-pcc-dark-secondary">{patch.rationale}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-pcc-danger-ink/30 bg-pcc-danger p-2.5 dark:border-pcc-dark-danger-ink/30 dark:bg-pcc-dark-danger">
                    <div className="text-[11px] font-semibold text-pcc-danger-ink dark:text-pcc-dark-danger-ink">
                      Original excerpt
                    </div>
                    <pre className="pcc-editorial mt-1 whitespace-pre-wrap break-words text-sm text-pcc-ink dark:text-pcc-dark-ink">
                      {patch.originalExcerpt}
                    </pre>
                  </div>
                  <div className="rounded-lg border border-pcc-evidence-ink/30 bg-pcc-evidence p-2.5 dark:border-pcc-dark-evidence-ink/30 dark:bg-pcc-dark-evidence">
                    <div className="text-[11px] font-semibold text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                      Proposed patch
                    </div>
                    <pre className="pcc-editorial mt-1 whitespace-pre-wrap break-words text-sm text-pcc-ink dark:text-pcc-dark-ink">
                      {patch.proposedExcerpt}
                    </pre>
                  </div>
                </div>
                {!binding.ok && binding.reason && (
                  <p className="text-pcc-stale-ink dark:text-pcc-dark-stale-ink">{binding.reason}</p>
                )}
                {onApplyManuscriptSyncPatch && (
                  <button
                    type="button"
                    disabled={!binding.ok || syncResultStale}
                    onClick={async () => {
                      const res = await onApplyManuscriptSyncPatch(patch, syncResult.context.baseRevision, syncResult.context.manuscriptVersionId);
                      setSyncMessage(res.ok ? res.message : '');
                      setSyncError(res.ok ? '' : res.message);
                    }}
                    className={ATELIER_BTN_PRIMARY}
                  >
                    Apply Scoped Manuscript Patch
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
