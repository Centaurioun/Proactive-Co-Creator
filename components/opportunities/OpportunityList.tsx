/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { OpportunityProposal } from '../../shared/narrativeTypes';
import type { OpportunityProposalStatus } from '../../lib/narrative/opportunityProposals';
import {
  ATELIER_BTN_QUIET,
  ATELIER_BTN_SECONDARY,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

interface OpportunityListProps {
  ordered: OpportunityProposal[];
  projectRevision: number;
  onTransition: (id: string, status: OpportunityProposalStatus, expectedRevision: number) => void;
  onSendToChangeReview?: (proposal: OpportunityProposal) => void;
}

const OpportunityList: React.FC<OpportunityListProps> = ({
  ordered,
  projectRevision,
  onTransition,
  onSendToChangeReview,
}) => {
  return (
    <section aria-labelledby="opportunity-list-title" className="space-y-2.5 text-pcc-ink dark:text-pcc-dark-ink">
      <h4 id="opportunity-list-title" className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
        Saved ideas ({ordered.length})
      </h4>
      {ordered.length === 0 ? (
        <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
          No opportunities saved for this project.
        </p>
      ) : (
        ordered.map((proposal) => {
          const fresh = proposal.lifecycleRevision === projectRevision;
          const transition = (status: OpportunityProposalStatus) =>
            onTransition(proposal.id, status, projectRevision);
          return (
            <article
              key={proposal.id}
              className={`${
                proposal.origin === 'ai' ? 'pcc-draft-surface' : 'pcc-canon-surface'
              } space-y-2 rounded-xl p-3.5 text-xs`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h5 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  {proposal.description}
                </h5>
                <div className="flex flex-wrap items-center gap-1.5">
                  <AtelierStatusBadge
                    tone={proposal.origin === 'ai' ? 'inference' : 'neutral'}
                    label={proposal.origin === 'ai' ? 'AI Suggestion' : 'User Idea'}
                  />
                  {proposal.category && (
                    <AtelierStatusBadge tone="neutral" hideGlyph label={proposal.category} className="capitalize" />
                  )}
                  <AtelierStatusBadge
                    tone={
                      proposal.status === 'accepted'
                        ? 'canon'
                        : proposal.status === 'staged'
                          ? 'action'
                          : proposal.status === 'rejected'
                            ? 'danger'
                            : 'neutral'
                    }
                    hideGlyph
                    label={proposal.status}
                    className="capitalize"
                  />
                </div>
              </div>
              <dl className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-pcc-secondary dark:text-pcc-dark-secondary">
                <div>
                  <dt className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Source refs</dt>
                  <dd>{proposal.sourceRefs.join(', ') || 'None supplied'}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Rationale</dt>
                  <dd>{proposal.rationale}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Potential benefit</dt>
                  <dd>{proposal.benefit}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Trade-off</dt>
                  <dd>{proposal.tradeOff}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Assumptions</dt>
                  <dd>{proposal.assumptions.join('; ') || 'None supplied'}</dd>
                </div>
                {proposal.options && proposal.options.length > 0 && (
                  <div className="sm:col-span-2">
                    <dt className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Concrete options</dt>
                    <dd>
                      <ul className="list-disc pl-4">
                        {proposal.options.map((opt, idx) => (
                          <li key={idx}>{opt}</li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                )}
              </dl>
              <p
                className={
                  fresh
                    ? 'text-pcc-muted dark:text-pcc-dark-muted'
                    : 'font-semibold text-pcc-stale-ink dark:text-pcc-dark-stale-ink'
                }
              >
                {fresh
                  ? `Based on project revision ${proposal.baseRevision}.`
                  : `Stale: based on revision ${proposal.baseRevision}; current revision is ${projectRevision}.`}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {(proposal.status === 'pending' || proposal.status === 'deferred') && (
                  <>
                    {proposal.status === 'pending' ? (
                      <button type="button" className={`${ATELIER_BTN_QUIET} min-h-7 px-2 py-0.5 text-[11px]`} onClick={() => transition('deferred')}>
                        Defer
                      </button>
                    ) : (
                      <button type="button" className={`${ATELIER_BTN_QUIET} min-h-7 px-2 py-0.5 text-[11px]`} onClick={() => transition('pending')}>
                        Reopen
                      </button>
                    )}
                    <button
                      type="button"
                      className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2 py-0.5 text-[11px]`}
                      disabled={!fresh}
                      onClick={() => transition('staged')}
                    >
                      Stage for review
                    </button>
                    <button
                      type="button"
                      className="min-h-7 rounded-md px-2 py-0.5 text-[11px] font-medium text-pcc-danger-ink hover:bg-pcc-danger dark:text-pcc-dark-danger-ink dark:hover:bg-pcc-dark-danger"
                      onClick={() => transition('rejected')}
                    >
                      Reject
                    </button>
                  </>
                )}
                {proposal.status === 'staged' && (
                  <>
                    <button
                      type="button"
                      className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2 py-0.5 text-[11px]`}
                      disabled={!fresh}
                      onClick={() => transition('accepted')}
                    >
                      Accept idea
                    </button>
                    <button
                      type="button"
                      className="min-h-7 rounded-md px-2 py-0.5 text-[11px] font-medium text-pcc-danger-ink hover:bg-pcc-danger dark:text-pcc-dark-danger-ink dark:hover:bg-pcc-dark-danger"
                      onClick={() => transition('rejected')}
                    >
                      Reject
                    </button>
                  </>
                )}
                {(proposal.status === 'staged' || proposal.status === 'accepted') && onSendToChangeReview && (
                  <button
                    type="button"
                    onClick={() => onSendToChangeReview(proposal)}
                    className="min-h-7 rounded-md border border-pcc-action/45 bg-pcc-action/10 px-2.5 py-0.5 text-[11px] font-semibold text-pcc-action hover:bg-pcc-action/15 dark:border-pcc-dark-action/45 dark:bg-pcc-dark-action/15 dark:text-pcc-dark-action"
                  >
                    Send to Change Review
                  </button>
                )}
              </div>
            </article>
          );
        })
      )}
    </section>
  );
};

export default OpportunityList;
