/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { AiPolishProposal } from '../../shared/types';
import { ATELIER_BTN_PRIMARY, ATELIER_BTN_SECONDARY } from '../ui/AtelierPrimitives';

interface PolishProposalBannerProps {
  polishProposal: AiPolishProposal;
  isPolishStale: boolean;
  polishStaleReason: string | null;
  isPolishingPrompt: boolean;
  onPolishPromptWithAi?: () => void;
  onAcceptPolishProposal?: () => void;
  onRejectPolishProposal?: () => void;
}

const PolishProposalBanner: React.FC<PolishProposalBannerProps> = ({
  polishProposal,
  isPolishStale,
  polishStaleReason,
  isPolishingPrompt,
  onPolishPromptWithAi,
  onAcceptPolishProposal,
  onRejectPolishProposal,
}) => {
  return (
    <div
      role="region"
      aria-label="Staged AI Polish Proposal"
      className={`mb-3 flex-shrink-0 space-y-2 rounded-md border p-3 ${
        isPolishStale
          ? 'border-pcc-stale/45 bg-pcc-stale/15 dark:border-pcc-dark-stale/45 dark:bg-pcc-dark-stale/15'
          : 'pcc-draft-surface'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`text-xs font-bold ${
            isPolishStale
              ? 'text-pcc-stale-ink dark:text-pcc-dark-stale-ink'
              : 'text-pcc-action dark:text-pcc-dark-action'
          }`}
        >
          {isPolishStale
            ? 'Stale AI Polish Proposal — Story Plan Changed Since Proposal'
            : 'Staged AI Narrative Polish Proposal (Review Before Applying)'}
        </span>
        <div className="flex items-center gap-1.5">
          {isPolishStale && onPolishPromptWithAi && (
            <button
              type="button"
              onClick={onPolishPromptWithAi}
              disabled={isPolishingPrompt}
              className="rounded-md bg-pcc-stale-ink px-2.5 py-1 text-xs font-semibold text-white hover:opacity-90 dark:bg-pcc-dark-stale-ink dark:text-pcc-dark-canvas"
            >
              {isPolishingPrompt ? 'Re-polishing...' : 'Re-polish Current Prompt'}
            </button>
          )}
          {onAcceptPolishProposal && !isPolishStale && (
            <button
              type="button"
              onClick={onAcceptPolishProposal}
              className={`${ATELIER_BTN_PRIMARY} px-2.5 py-1`}
            >
              Accept Polished Prompt
            </button>
          )}
          {onRejectPolishProposal && (
            <button
              type="button"
              onClick={onRejectPolishProposal}
              className={`${ATELIER_BTN_SECONDARY} px-2.5 py-1`}
            >
              Discard Proposal
            </button>
          )}
        </div>
      </div>
      {isPolishStale && polishStaleReason && (
        <p className="text-xs text-pcc-stale-ink dark:text-pcc-dark-stale-ink" role="alert">
          {polishStaleReason}
        </p>
      )}
      <pre className="pcc-sheet max-h-28 overflow-y-auto whitespace-pre-wrap rounded p-2 font-mono text-xs text-pcc-ink dark:text-pcc-dark-ink">
        {polishProposal.polishedPrompt || polishProposal.proposedPrompt}
      </pre>
    </div>
  );
};

export default PolishProposalBanner;
