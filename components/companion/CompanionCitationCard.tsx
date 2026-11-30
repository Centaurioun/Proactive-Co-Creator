/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  resolveCitationDiffCard,
  type CitationAnchorInput,
} from '../../lib/narrative/context/citationAnchorResolver';
import type { CreativeProject } from '../../shared/types';

export interface CompanionCitationCardProps {
  project: CreativeProject;
  anchor: CitationAnchorInput | null;
  onOpenFullInspector: (anchor: CitationAnchorInput) => void;
  onJumpToSection: (sectionId: string) => void;
}

export const CompanionCitationCard: React.FC<CompanionCitationCardProps> = ({
  project,
  anchor,
  onOpenFullInspector,
  onJumpToSection,
}) => {
  return (
    <div className="space-y-3" data-testid="companion-citation-diff">
      {!anchor ? (
        <div className="rounded-lg border border-pcc-line bg-pcc-canvas p-3 text-[11px] text-pcc-muted dark:border-pcc-dark-line dark:bg-pcc-dark-canvas dark:text-pcc-dark-muted">
          Click any citation or issue anchor in Story Q&amp;A or Review to inspect exact archived-vs-current UTF-16 diffs here.
        </div>
      ) : (
        (() => {
          const card = resolveCitationDiffCard(project, anchor);
          return (
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {card.label}
                  </div>
                  <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    {card.targetTitle} · <span className="font-mono tabular-nums">{card.status}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenFullInspector(anchor)}
                  className="shrink-0 rounded border border-pcc-line px-2 py-1 text-[11px] font-medium hover:bg-pcc-canvas dark:border-pcc-dark-line"
                >
                  Full Inspector
                </button>
              </div>
              <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                {card.explanation}
              </p>
              <div className="rounded border border-pcc-line bg-pcc-canvas p-2 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
                <div className="text-[10px] font-semibold uppercase text-pcc-muted">
                  Archived Quote (r{card.anchoredRevision ?? '?'} · {card.archivedSpan.startOffset}..
                  {card.archivedSpan.endOffset})
                </div>
                <p className="mt-1 whitespace-pre-wrap text-[11px] text-pcc-ink dark:text-pcc-dark-ink">
                  “{card.archivedSpan.quote}”
                </p>
              </div>
              {card.resolvedSpan && (
                <div className="rounded-lg border border-pcc-evidence-ink/35 bg-pcc-evidence p-2 dark:border-pcc-dark-evidence-ink/35 dark:bg-pcc-dark-evidence">
                  <div className="text-[10px] font-semibold uppercase text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink pcc-tabular">
                    Current Verified Span ({card.resolvedSpan.startOffset}..
                    {card.resolvedSpan.endOffset})
                  </div>
                  <p className="pcc-editorial mt-1 whitespace-pre-wrap text-[12px] text-pcc-ink dark:text-pcc-dark-ink">
                    {card.resolvedSpan.contextBefore}
                    <mark className="rounded bg-pcc-evidence-ink/20 px-0.5 text-pcc-ink dark:bg-pcc-dark-evidence-ink/25 dark:text-pcc-dark-ink">
                      {card.resolvedSpan.excerpt}
                    </mark>
                    {card.resolvedSpan.contextAfter}
                  </p>
                </div>
              )}
              {card.sourceKind === 'manuscript' && (
                <button
                  type="button"
                  onClick={() => onJumpToSection(card.targetId)}
                  className="rounded border border-pcc-action/40 bg-pcc-surface px-2.5 py-1 text-[11px] font-semibold text-pcc-action hover:bg-pcc-canvas dark:bg-pcc-dark-surface"
                >
                  Jump to Section
                </button>
              )}
            </div>
          );
        })()
      )}
    </div>
  );
};
