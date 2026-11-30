/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { compareProjectsLocally } from '../../lib/narrative/multiverse/alternativeProjectEngine';
import type { CreativeProject } from '../../shared/types';

export interface CompanionAlternativeCompareProps {
  activeProject: CreativeProject;
  savedProjects: CreativeProject[];
  compareProjectId: string;
  onSelectCompareProjectId: (projectId: string) => void;
  onOpenFullMultiverse: () => void;
}

export const CompanionAlternativeCompare: React.FC<CompanionAlternativeCompareProps> = ({
  activeProject,
  savedProjects,
  compareProjectId,
  onSelectCompareProjectId,
  onOpenFullMultiverse,
}) => {
  const otherProjects = savedProjects.filter((p) => p.id !== activeProject.id);

  return (
    <div className="space-y-3" data-testid="companion-alternative-compare">
      <div className="pcc-reference-surface rounded-lg p-2.5 text-[11px]">
        <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
          ◌ Side-by-Side Alternative Diff (Read-Only)
        </div>
        <div className="mt-0.5 text-pcc-secondary dark:text-pcc-dark-secondary">
          Active Write Target: <strong>{activeProject.name}</strong>
        </div>
      </div>

      {otherProjects.length === 0 ? (
        <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
          Create an Alternative Project from Story Lab or E3 Proposal Review to compare branches side by side.
        </p>
      ) : (
        (() => {
          const compareTarget =
            otherProjects.find((p) => p.id === compareProjectId) ?? otherProjects[0];
          const diff = compareProjectsLocally(activeProject, compareTarget);
          return (
            <div className="space-y-2.5">
              <select
                aria-label="Select alternative project to compare"
                value={compareTarget.id}
                onChange={(e) => onSelectCompareProjectId(e.target.value)}
                className="w-full rounded-md border border-pcc-control bg-pcc-surface px-2 py-1 text-xs dark:border-pcc-dark-control dark:bg-pcc-dark-surface"
              >
                {otherProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (r{p.revision})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <div className="pcc-canon-surface rounded-lg p-2">
                  <div className="text-pcc-muted dark:text-pcc-dark-muted">Changed Sections</div>
                  <div className="font-bold pcc-tabular">
                    {diff.summaryCounts.modifiedSections +
                      diff.summaryCounts.addedSections +
                      diff.summaryCounts.removedSections}
                  </div>
                </div>
                <div className="pcc-canon-surface rounded-lg p-2">
                  <div className="text-pcc-muted dark:text-pcc-dark-muted">Changed Entities</div>
                  <div className="font-bold pcc-tabular">{diff.summaryCounts.changedEntities}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenFullMultiverse}
                className="w-full rounded-lg border border-pcc-action bg-pcc-surface px-2.5 py-1.5 text-xs font-semibold text-pcc-action hover:bg-pcc-mat dark:border-pcc-dark-action dark:bg-pcc-dark-surface dark:text-pcc-dark-action dark:hover:bg-pcc-dark-mat"
              >
                Open Full Multiverse &amp; Selective Transfer →
              </button>
            </div>
          );
        })()
      )}
    </div>
  );
};
