/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { getEffectiveAttributeValue } from '../../lib/beliefGraphUtils';
import { resolveConsistencyIssueTarget } from '../../lib/consistencyChecker';
import { computePromptDigest } from '../../lib/promptBuilder';
import type {
  ConsistencyIssue,
  ConsistencyIssueTarget,
  CreativeProject,
} from '../../shared/types';
import type { ReadinessItem } from '../../lib/narrative/diagnostics/engine';
import { ATELIER_BTN_PRIMARY, ATELIER_BTN_SECONDARY } from '../ui/AtelierPrimitives';

export interface ConsistencyFixPreview {
  issueId: string;
  projectId: string;
  baseRevision: number;
  baseSnapshotDigest: string;
  baseSnapshotJson: string;
  entityId: string;
  before: string;
  after: string;
}

export interface ChecksPanelProps {
  project: CreativeProject;
  readinessItems: ReadinessItem[];
  actualConsistencyIssues: ConsistencyIssue[];
  consistencyFixPreview: ConsistencyFixPreview | null;
  previewIsStale: boolean;
  onSetConsistencyFixPreview: (preview: ConsistencyFixPreview | null) => void;
  onNavigateConsistencyTarget?: (target: ConsistencyIssueTarget) => void;
  onOpenReviewDiagnostics?: () => void;
}

const ChecksPanel: React.FC<ChecksPanelProps> = ({
  project,
  readinessItems,
  actualConsistencyIssues,
  consistencyFixPreview,
  previewIsStale,
  onSetConsistencyFixPreview,
  onNavigateConsistencyTarget,
  onOpenReviewDiagnostics,
}) => {
  const { snapshot } = project;

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
            Continuity &amp; Consistency Review
          </h3>
          <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
            Separates project readiness prompts from real continuity conflicts without silently rewriting your story.
          </p>
        </div>
        {onOpenReviewDiagnostics && (
          <button
            type="button"
            onClick={onOpenReviewDiagnostics}
            className={`${ATELIER_BTN_PRIMARY} !min-h-7 !px-2.5 !py-1 !text-[11px]`}
          >
            Open Full Diagnostics &amp; Fixes
          </button>
        )}
      </div>

      {readinessItems.length > 0 && (
        <section
          aria-label="Project readiness checklist"
          className="pcc-reference-surface rounded-md p-3 space-y-1.5 text-xs"
        >
          <h4 className="font-semibold text-pcc-action dark:text-pcc-dark-action">
            Project Readiness ({readinessItems.length})
          </h4>
          <p className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
            Readiness reminders are optional setup items and are kept separate from continuity conflicts.
          </p>
          <ul className="space-y-1">
            {readinessItems.map((item) => {
              const fieldLabel = item.storyField
                ?.replace(/([A-Z])/g, ' $1')
                .replace(/^./, (first) => first.toUpperCase());
              return (
                <li key={item.id} className="flex items-center justify-between gap-2 text-pcc-ink dark:text-pcc-dark-ink">
                  <span>{item.title}</span>
                  {item.storyField && (
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateConsistencyTarget?.({
                          id: item.id,
                          kind: 'story_bible',
                          label: `Open ${item.storyField}`,
                          storyField: item.storyField,
                        })
                      }
                      className="text-[11px] font-semibold text-pcc-action dark:text-pcc-dark-action hover:underline shrink-0"
                    >
                      Open {fieldLabel} field
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {actualConsistencyIssues.length === 0 ? (
        <div className="p-5 text-center rounded-md border border-pcc-evidence-ink/35 bg-pcc-evidence dark:border-pcc-dark-evidence-ink/35 dark:bg-pcc-dark-evidence">
          <p className="text-xs font-semibold text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
            ● No local consistency conflicts detected.
          </p>
          <p className="text-xs text-pcc-evidence-ink/90 dark:text-pcc-dark-evidence-ink/90 mt-1">
            All confirmed entities, exclusions, and Story Bible properties are aligned.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {actualConsistencyIssues.map((issue) => (
            <div
              key={issue.id}
              className={`p-3 rounded-md border text-xs space-y-1.5 ${
                issue.severity === 'error'
                  ? 'border-pcc-danger-ink/45 bg-pcc-danger dark:border-pcc-dark-danger-ink/45 dark:bg-pcc-dark-danger'
                  : 'border-pcc-stale-ink/45 bg-pcc-stale dark:border-pcc-dark-stale-ink/45 dark:bg-pcc-dark-stale'
              }`}
            >
              <div className="text-[11px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
                <span className="uppercase font-semibold">
                  {issue.severity === 'error' ? '◆ ' : '◐ '}
                  {issue.severity}
                </span>
                <span aria-hidden="true"> · </span>
                <span>{issue.category.replace(/_/g, ' ')}</span>
              </div>
              <h4 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{issue.title}</h4>
              <p className="text-pcc-secondary dark:text-pcc-dark-secondary">{issue.description}</p>
              {issue.suggestedFix && (
                <p className="text-pcc-secondary dark:text-pcc-dark-secondary italic">
                  Recommendation: {issue.suggestedFix}
                </p>
              )}
              {issue.category === 'violated_exclusion' &&
                !issue.id.startsWith('issue_excl_conflict_') &&
                issue.targets?.some(
                  (target) =>
                    target.kind === 'entity' &&
                    target.entityId &&
                    issue.id === `issue_excl_${target.entityId}`
                ) && (
                  <button
                    type="button"
                    className={`${ATELIER_BTN_SECONDARY} !min-h-7 !px-2.5 !py-1 !text-[11px] !border-pcc-inference-ink/45 !text-pcc-inference-ink dark:!border-pcc-dark-inference-ink/45 dark:!text-pcc-dark-inference-ink`}
                    onClick={() => {
                      const target = issue.targets?.find(
                        (item) =>
                          item.kind === 'entity' &&
                          item.entityId &&
                          issue.id === `issue_excl_${item.entityId}`
                      );
                      if (!target?.entityId) return;
                      const resolved = resolveConsistencyIssueTarget(snapshot, target);
                      if (!resolved.ok || resolved.kind !== 'entity') return;
                      const existence = resolved.entity.attributes.find(
                        (attribute) =>
                          attribute.name === 'existence' || attribute.name === 'existence_in_image'
                      );
                      const currentSnapshotJson = JSON.stringify(snapshot);
                      onSetConsistencyFixPreview({
                        issueId: issue.id,
                        projectId: project.id,
                        baseRevision: project.revision ?? 1,
                        baseSnapshotDigest: computePromptDigest(currentSnapshotJson, snapshot.mode),
                        baseSnapshotJson: currentSnapshotJson,
                        entityId: resolved.entity.id!,
                        before: existence
                          ? `Present (${getEffectiveAttributeValue(existence)})`
                          : 'Present (implicit; no existence field)',
                        after: 'Absent (proposed)',
                      });
                    }}
                  >
                    Preview possible fix
                  </button>
                )}
              {issue.targets && issue.targets.length > 0 && (
                <div
                  className="flex flex-wrap items-center gap-1.5 pt-1"
                  aria-label={`Navigation targets for ${issue.title}`}
                >
                  {issue.targets.map((target) => {
                    const resolved = resolveConsistencyIssueTarget(snapshot, target);
                    if (!resolved.ok) {
                      return (
                        <button
                          key={target.id}
                          type="button"
                          disabled
                          title={resolved.reason}
                          className="px-2 py-1 text-[11px] font-medium rounded border border-pcc-line bg-pcc-mat text-pcc-muted dark:border-pcc-dark-line dark:bg-pcc-dark-mat dark:text-pcc-dark-muted cursor-not-allowed"
                        >
                          {target.label} (Unavailable)
                        </button>
                      );
                    }
                    return (
                      <button
                        key={target.id}
                        type="button"
                        onClick={() => onNavigateConsistencyTarget?.(target)}
                        className={`${ATELIER_BTN_SECONDARY} !min-h-7 !px-2.5 !py-1 !text-[11px] !border-pcc-action/45 !text-pcc-action dark:!border-pcc-dark-action/45 dark:!text-pcc-dark-action`}
                      >
                        {target.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {consistencyFixPreview && (
        <section
          aria-labelledby="consistency-fix-preview-heading"
          className="pcc-draft-surface rounded-md p-3 space-y-2 text-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <h4 id="consistency-fix-preview-heading" className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              ◐ Possible change preview
            </h4>
            <button
              type="button"
              className="underline text-pcc-action dark:text-pcc-dark-action focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus"
              onClick={() => onSetConsistencyFixPreview(null)}
            >
              Close preview
            </button>
          </div>
          {previewIsStale ? (
            <p role="status" className="text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
              This proposal is unavailable because its project, revision, contents, finding, or target changed. Reopen a current finding to preview again.
            </p>
          ) : (
            <>
              <dl className="grid gap-2 sm:grid-cols-2">
                <div className="rounded border border-pcc-danger-ink/40 bg-pcc-danger/60 p-2 dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger/60">
                  <dt className="font-semibold text-pcc-danger-ink dark:text-pcc-dark-danger-ink">Before</dt>
                  <dd className="text-pcc-ink dark:text-pcc-dark-ink">{consistencyFixPreview.before}</dd>
                </div>
                <div className="rounded border border-pcc-evidence-ink/40 bg-pcc-evidence/60 p-2 dark:border-pcc-dark-evidence-ink/40 dark:bg-pcc-dark-evidence/60">
                  <dt className="font-semibold text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">Proposed after</dt>
                  <dd className="text-pcc-ink dark:text-pcc-dark-ink">{consistencyFixPreview.after}</dd>
                </div>
              </dl>
              <p className="text-pcc-secondary dark:text-pcc-dark-secondary">
                Read-only preview · project {consistencyFixPreview.projectId} · revision r
                {consistencyFixPreview.baseRevision} · base {consistencyFixPreview.baseSnapshotDigest}
              </p>
              <p className="font-medium text-pcc-ink dark:text-pcc-dark-ink">No project change has been made.</p>
            </>
          )}
        </section>
      )}
    </div>
  );
};

export default ChecksPanel;
