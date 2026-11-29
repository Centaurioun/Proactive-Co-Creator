/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import type { CreativeProject, ProjectRevision } from '../../shared/types';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

interface RevisionComparisonSectionProps {
  project: CreativeProject;
  onRestoreRevision: (revisionId: string) => void;
}

const RevisionComparisonSection: React.FC<RevisionComparisonSectionProps> = ({
  project,
  onRestoreRevision,
}) => {
  const initialRevisionId = project.revisions[1]?.id ?? project.revisions[0]?.id ?? '';
  const [revisionUi, setRevisionUi] = useState({
    projectId: project.id,
    revision: project.revision,
    selectedId: initialRevisionId,
    restorePreviewId: '',
  });
  const revisionUiForProject =
    revisionUi.projectId === project.id && revisionUi.revision === project.revision
      ? revisionUi
      : {
          projectId: project.id,
          revision: project.revision,
          selectedId: initialRevisionId,
          restorePreviewId: '',
        };
  const selectedRevision: ProjectRevision | undefined =
    project.revisions.find((revision) => revision.id === revisionUiForProject.selectedId) ??
    project.revisions[1] ??
    project.revisions[0];
  const restoreRevisionPreviewId = revisionUiForProject.restorePreviewId;
  const currentRevision =
    project.revisions.find((revision) => revision.revisionNumber === project.revision) ??
    project.revisions[0];

  const pendingDecisions = project.snapshot.decisions.filter((decision) => decision.status === 'pending');
  const pendingImportProposals = (project.narrative?.proposals ?? []).filter((proposal) => proposal.approval === 'pending');
  const openOpportunityProposals = (project.narrative?.opportunities ?? []).filter(
    (proposal) => proposal.status === 'pending' || proposal.status === 'deferred' || proposal.status === 'staged'
  );
  const staleOpportunityCount = openOpportunityProposals.filter(
    (proposal) => proposal.lifecycleRevision !== project.revision
  ).length;
  const pendingProposalCount =
    pendingDecisions.length + pendingImportProposals.length + openOpportunityProposals.length;

  const currentPlanSnapshot = currentRevision?.snapshot ?? project.snapshot;
  const selectedPlanSnapshot = selectedRevision?.snapshot;
  const revisionCompareFields = selectedPlanSnapshot
    ? [
        { label: 'Original idea', before: selectedPlanSnapshot.originalIdea, after: currentPlanSnapshot.originalIdea },
        { label: 'Refined prompt', before: selectedPlanSnapshot.refinedPrompt, after: currentPlanSnapshot.refinedPrompt },
        { label: 'Mode', before: selectedPlanSnapshot.mode, after: currentPlanSnapshot.mode },
        { label: 'Story elements', before: String(selectedPlanSnapshot.entities.length), after: String(currentPlanSnapshot.entities.length) },
        { label: 'Relationships', before: String(selectedPlanSnapshot.relationships.length), after: String(currentPlanSnapshot.relationships.length) },
      ].filter((field) => field.before !== field.after)
    : [];

  return (
    <section id="revision-history" tabIndex={-1} aria-labelledby="revision-history-heading" className="mx-auto max-w-7xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="revision-history-heading" className="pcc-editorial text-2xl font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Revision history
          </h2>
          <p className="mt-1 text-sm text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
            {project.name} · Current revision {project.revision} · {project.persistedRevision === project.revision ? 'Saved' : 'Save pending'}
          </p>
        </div>
        <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">
          {project.revisions.length} saved plan revisions
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(190px,0.7fr)_minmax(0,2fr)] xl:grid-cols-[minmax(190px,0.72fr)_minmax(0,2fr)_minmax(220px,0.82fr)]">
        <aside aria-label="Saved revisions" className="pcc-canon-surface space-y-2 rounded-xl p-3">
          <p className="px-1 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">Saved revisions</p>
          {project.revisions.length === 0 ? (
            <p className="p-2 text-sm text-pcc-muted dark:text-pcc-dark-muted">No saved revisions yet.</p>
          ) : (
            <ol className="max-h-[60vh] space-y-2 overflow-y-auto">
              {project.revisions.map((revision) => {
                const isCurrent = revision === currentRevision || revision.revisionNumber === project.revision;
                const isSelected = revision.id === selectedRevision?.id;
                return (
                  <li key={revision.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setRevisionUi({ ...revisionUiForProject, selectedId: revision.id, restorePreviewId: '' })}
                      className={`w-full rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus ${
                        isSelected
                          ? 'border-pcc-action bg-pcc-mat dark:border-pcc-dark-action dark:bg-pcc-dark-mat'
                          : 'border-pcc-line bg-pcc-surface hover:bg-pcc-canvas dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:hover:bg-pcc-dark-canvas'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink pcc-tabular">
                        <span>Revision {revision.revisionNumber ?? '—'}</span>
                        {isCurrent && (
                          <AtelierStatusBadge tone="canon" label="Current" />
                        )}
                      </span>
                      <span className="mt-1 block truncate text-sm text-pcc-ink dark:text-pcc-dark-ink">{revision.label}</span>
                      <span className="mt-1 block text-xs text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">
                        {new Date(revision.timestamp).toLocaleString()}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </aside>

        <section className="pcc-canon-surface min-w-0 space-y-3 rounded-xl p-4 sm:p-5" aria-label="Revision comparison">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="pcc-editorial text-xl font-semibold text-pcc-ink dark:text-pcc-dark-ink">Compare plan snapshots</h3>
            {selectedRevision && (
              <p className="text-sm text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
                Revision {selectedRevision.revisionNumber ?? '—'} <span className="px-1">vs</span> Current · Revision {project.revision}
              </p>
            )}
          </div>
          {selectedRevision ? (
            <>
              <div className="rounded-lg border border-pcc-line bg-pcc-canvas/50 p-4 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/50">
                <p className="text-xs font-semibold uppercase tracking-wide text-pcc-action dark:text-pcc-dark-action pcc-tabular">
                  Saved Revision {selectedRevision.revisionNumber ?? ''}
                </p>
                <p className="mt-2 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">{selectedRevision.label}</p>
                <p className="mt-1 text-sm text-pcc-secondary dark:text-pcc-dark-secondary">{selectedRevision.summary}</p>
                {revisionCompareFields.length > 0 ? (
                  <dl className="mt-4 space-y-3">
                    {revisionCompareFields.map((field) => (
                      <div key={field.label} className="grid gap-2 border-t border-pcc-line pt-3 sm:grid-cols-2 dark:border-pcc-dark-line">
                        <dt className="text-xs font-semibold text-pcc-muted dark:text-pcc-dark-muted sm:col-span-2">{field.label}</dt>
                        <dd className="min-w-0 whitespace-pre-wrap break-words text-sm text-pcc-secondary dark:text-pcc-dark-secondary">
                          {field.before || <span className="italic text-pcc-muted dark:text-pcc-dark-muted">Empty</span>}
                        </dd>
                        <dd className="min-w-0 whitespace-pre-wrap break-words text-sm font-medium text-pcc-action dark:text-pcc-dark-action">
                          {field.after || <span className="italic text-pcc-muted dark:text-pcc-dark-muted">Empty</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="mt-4 text-sm text-pcc-muted dark:text-pcc-dark-muted">
                    The available plan fields match the current saved snapshot.
                  </p>
                )}
              </div>
              <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
                Revision snapshots store the story plan. Manuscript text and unapplied proposals are separate records and are not restored from this comparison.
              </p>
            </>
          ) : (
            <p className="text-sm text-pcc-muted dark:text-pcc-dark-muted">There are no saved plan revisions to compare.</p>
          )}
        </section>

        <aside className="pcc-canon-surface space-y-4 rounded-xl p-4 sm:p-5" aria-label="Revision details and recovery">
          {selectedRevision ? (
            <>
              <div>
                <h3 className="font-display text-base font-semibold text-pcc-ink dark:text-pcc-dark-ink">Revision details</h3>
                <p className="mt-2 text-sm text-pcc-ink dark:text-pcc-dark-ink pcc-tabular">
                  Selected: Revision {selectedRevision.revisionNumber ?? '—'}
                </p>
                <p className="mt-1 text-sm text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">
                  {new Date(selectedRevision.timestamp).toLocaleString()}
                </p>
                <p className="mt-2 text-sm text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
                  {selectedRevision.changeCount} recorded change{selectedRevision.changeCount === 1 ? '' : 's'}
                </p>
              </div>
              <div className="border-t border-pcc-line pt-3 dark:border-pcc-dark-line">
                <h4 className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">Unapplied proposals</h4>
                <p className="mt-1 text-2xl font-semibold text-pcc-ink dark:text-pcc-dark-ink pcc-tabular">{pendingProposalCount}</p>
                <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
                  Proposal records remain reviewable separately; they are not restorable revisions.
                </p>
                {staleOpportunityCount > 0 && (
                  <p className="mt-2 rounded-lg border border-pcc-stale-ink/30 bg-pcc-stale px-3 py-2 text-xs text-pcc-stale-ink dark:border-pcc-dark-stale-ink/30 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink">
                    {staleOpportunityCount} enhancement proposal{staleOpportunityCount === 1 ? ' is' : 's are'} stale against the current revision.
                  </p>
                )}
              </div>
              {selectedRevision.id !== currentRevision?.id && selectedRevision.revisionNumber !== project.revision && (
                <button
                  type="button"
                  className={`${ATELIER_BTN_SECONDARY} min-h-11 w-full`}
                  onClick={() => setRevisionUi({ ...revisionUiForProject, restorePreviewId: selectedRevision.id })}
                >
                  Review restore
                </button>
              )}
            </>
          ) : (
            <p className="text-sm text-pcc-muted dark:text-pcc-dark-muted">Select a saved revision to review it.</p>
          )}
        </aside>
      </div>

      {restoreRevisionPreviewId && selectedRevision && (
        <div
          role="group"
          aria-labelledby="revision-restore-preview-title"
          className="space-y-3 rounded-xl border border-pcc-stale-ink/40 bg-pcc-stale p-4 dark:border-pcc-dark-stale-ink/40 dark:bg-pcc-dark-stale"
        >
          <div>
            <h3 id="revision-restore-preview-title" className="font-semibold text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
              Restore saved Revision {selectedRevision.revisionNumber ?? '—'}?
            </h3>
            <p className="mt-1 text-sm text-pcc-ink dark:text-pcc-dark-ink">
              This commits its saved plan snapshot as a new revision. The current state is first preserved as a safety checkpoint. Manuscript text and unapplied proposals remain outside the revision restore.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={ATELIER_BTN_PRIMARY}
              onClick={() => {
                onRestoreRevision(selectedRevision.id);
                setRevisionUi({ ...revisionUiForProject, restorePreviewId: '' });
              }}
            >
              Restore Revision {selectedRevision.revisionNumber ?? ''}
            </button>
            <button
              type="button"
              className={ATELIER_BTN_SECONDARY}
              onClick={() => setRevisionUi({ ...revisionUiForProject, restorePreviewId: '' })}
            >
              Keep current revision
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export default RevisionComparisonSection;
