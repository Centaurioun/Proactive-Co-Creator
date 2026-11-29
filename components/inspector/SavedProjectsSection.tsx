/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import type { CreativeProject } from '../../shared/types';
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_INPUT,
} from '../ui/AtelierPrimitives';

interface SavedProjectsSectionProps {
  currentProjectId: string;
  savedProjects: CreativeProject[];
  onSwitchProject: (projectId: string) => void;
  onCreateNewProject: (name: string, initialPrompt: string) => void;
  onDeleteProject: (projectId: string) => void;
}

const SavedProjectsSection: React.FC<SavedProjectsSectionProps> = ({
  currentProjectId,
  savedProjects,
  onSwitchProject,
  onCreateNewProject,
  onDeleteProject,
}) => {
  const [newProjName, setNewProjName] = useState('');
  const [newProjIdea, setNewProjIdea] = useState('');

  return (
    <div
      id="project-management"
      tabIndex={-1}
      className="space-y-2 border-t border-pcc-line pt-4 dark:border-pcc-dark-line"
    >
      <h3 className="font-display text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
        Saved Local Projects ({savedProjects.length})
      </h3>
      <p className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
        Automatically saved in browser storage (IndexedDB + localStorage).
      </p>
      <div className="space-y-1.5">
        {savedProjects.map((proj) => {
          const isCurrent = proj.id === currentProjectId;
          return (
            <div
              key={proj.id}
              className={`flex items-center justify-between gap-2 rounded-lg border p-2 text-xs transition-colors ${
                isCurrent
                  ? 'border-pcc-action bg-pcc-action-tint/50 dark:border-pcc-dark-action dark:bg-pcc-dark-action-tint/35'
                  : 'border-pcc-line bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-surface'
              }`}
            >
              <button
                type="button"
                onClick={() => onSwitchProject(proj.id)}
                className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus"
              >
                <div className="truncate font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  {proj.name}
                </div>
                <div className="pcc-tabular text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                  {proj.revisions.length} revisions · {proj.snapshot.mode} mode
                </div>
              </button>
              {savedProjects.length > 1 && (
                <button
                  type="button"
                  onClick={() => onDeleteProject(proj.id)}
                  className={`${ATELIER_BTN_DANGER} min-h-7 px-2 py-0.5 text-xs`}
                  aria-label={`Delete project ${proj.name}`}
                >
                  Delete
                </button>
              )}
            </div>
          );
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (newProjName.trim() && newProjIdea.trim()) {
            onCreateNewProject(newProjName.trim(), newProjIdea.trim());
            setNewProjName('');
            setNewProjIdea('');
          }
        }}
        className="space-y-1.5 pt-2"
      >
        <input
          type="text"
          value={newProjName}
          onChange={(e) => setNewProjName(e.target.value)}
          placeholder="New project title..."
          aria-label="New project title"
          className={`${ATELIER_INPUT} py-1.5 text-xs`}
        />
        <input
          type="text"
          value={newProjIdea}
          onChange={(e) => setNewProjIdea(e.target.value)}
          placeholder="Initial story or scene idea..."
          aria-label="New project initial prompt"
          className={`${ATELIER_INPUT} py-1.5 text-xs`}
        />
        <button
          type="submit"
          disabled={!newProjName.trim() || !newProjIdea.trim()}
          className={`${ATELIER_BTN_PRIMARY} w-full`}
        >
          Create Project
        </button>
      </form>
    </div>
  );
};

export default SavedProjectsSection;
