/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { CreativeProject } from '../shared/types';
import type { SavePresentation } from '../lib/workspace/savePresentation';
import type { ProviderStatusPillSummary } from '../lib/controller/useProviderHubStatus';
import type { WorkspaceDisclosureMode, WorkspaceResumeBreadcrumb } from '../lib/workspacePreference';

export type WorkspaceSection = 'workspace' | 'story-bible' | 'output' | 'history';

interface HeaderProps {
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  onShowInfo: () => void;
  onLoadSampleProject?: () => void;
  project?: CreativeProject;
  projects?: CreativeProject[];
  onSwitchProject?: (projectId: string) => void;
  onNewProject?: () => void;
  onOpenImport?: () => void;
  importDisabled?: boolean;
  onOpenProjects?: () => void;
  savePresentation?: SavePresentation;
  providerStatusPill?: ProviderStatusPillSummary;
  onOpenAiSettings?: () => void;
  onOpenCommandPalette?: () => void;
  disclosureMode?: WorkspaceDisclosureMode;
  onToggleDisclosureMode?: () => void;
  resumeBreadcrumb?: WorkspaceResumeBreadcrumb | null;
  onResumeWork?: () => void;
}

const Header: React.FC<HeaderProps> = ({
  isDarkMode,
  toggleDarkMode,
  onShowInfo,
  onLoadSampleProject,
  project,
  projects = [],
  onSwitchProject,
  onNewProject,
  onOpenImport,
  importDisabled = false,
  onOpenProjects: _onOpenProjects,
  savePresentation = 'saved',
  providerStatusPill,
  onOpenAiSettings,
  onOpenCommandPalette,
  disclosureMode = 'calm',
  onToggleDisclosureMode,
  resumeBreadcrumb,
  onResumeWork,
}) => {
  const projectOptions = projects.some((item) => item.id === project?.id)
    ? projects
    : project
      ? [...projects, project]
      : projects;
  const saveLabel: Record<SavePresentation, string> = {
    'draft-unsaved': 'Draft not saved',
    'project-unsaved': 'Changes not saved',
    saving: 'Saving…',
    saved: 'Saved',
    conflict: 'Storage conflict',
    failed: 'Save failed',
    restoring: 'Restoring…',
  };

  return (
    <header className="border-b border-pcc-line bg-pcc-surface px-3 py-1.5 text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink transition-colors duration-150 flex-shrink-0 sm:px-5 sm:py-2.5">
      <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <a
            href="#workspace"
            className="font-display text-sm font-bold tracking-tight whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus rounded"
          >
            PCC
          </a>
          {project && (
            <label className="flex min-w-0 items-center gap-1.5 border-l border-pcc-line pl-2 text-xs dark:border-pcc-dark-line sm:gap-2 sm:pl-3">
              <span className="sr-only">Current project</span>
              <select
                aria-label="Current project"
                value={project.id}
                onChange={(event) => onSwitchProject?.(event.target.value)}
                className="min-h-9 sm:min-h-11 max-w-[min(36vw,13rem)] truncate rounded-md border border-pcc-line bg-transparent px-1.5 py-1 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-line sm:max-w-64 sm:px-2 sm:py-1.5"
              >
                {projectOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <span className="hidden sm:inline max-w-none text-xs text-pcc-muted dark:text-pcc-dark-muted" role="status" aria-live="polite" data-save-presentation={savePresentation}>
                {saveLabel[savePresentation]} · r{project.revision}
              </span>
            </label>
          )}
        </div>

        <div className="flex max-w-full flex-wrap items-center justify-end gap-1 sm:gap-1.5">
        {providerStatusPill && onOpenAiSettings && (
          <button
            type="button"
            onClick={onOpenAiSettings}
            aria-haspopup="dialog"
            title={providerStatusPill.detail}
            aria-label={`AI provider: ${providerStatusPill.providerLabel}, ${providerStatusPill.modelLabel}. Open AI settings.`}
            data-provider-status={providerStatusPill.state}
            className="inline-flex min-h-9 sm:min-h-11 max-w-[9.5rem] sm:max-w-[14rem] items-center gap-1.5 rounded-md border border-pcc-line bg-pcc-canvas px-2 sm:px-2.5 text-xs font-medium text-pcc-ink transition-colors hover:bg-pcc-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-line dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-surface"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${
                providerStatusPill.state === 'ready'
                  ? 'bg-emerald-600 dark:bg-emerald-400'
                  : providerStatusPill.state === 'needs-attention'
                    ? 'bg-amber-500 dark:bg-amber-400'
                    : providerStatusPill.state === 'offline'
                      ? 'bg-red-500 dark:bg-red-400'
                      : 'bg-gray-400'
              }`}
            />
            <span className="truncate">
              {providerStatusPill.providerLabel}
              <span className="hidden text-pcc-muted dark:text-pcc-dark-muted md:inline">
                {' '}· {providerStatusPill.modelLabel}
              </span>
            </span>
          </button>
        )}
        {resumeBreadcrumb && onResumeWork && (
          <button
            type="button"
            data-testid="resume-work-btn"
            onClick={onResumeWork}
            title={`Resume last position: ${resumeBreadcrumb.label}`}
            className="hidden min-h-11 max-w-[14rem] items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus xl:inline-flex dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
          >
            <span className="truncate">Resume: {resumeBreadcrumb.label}</span>
          </button>
        )}
        {onOpenCommandPalette && (
          <button
            type="button"
            data-testid="open-command-palette-btn"
            onClick={onOpenCommandPalette}
            aria-haspopup="dialog"
            title="Open Command Palette (Ctrl/Cmd + K)"
            className="hidden sm:inline-flex min-h-11 items-center gap-1 rounded-md border border-pcc-line bg-pcc-canvas px-2.5 text-xs font-medium text-pcc-ink hover:bg-pcc-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-line dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-surface"
          >
            <span>Command</span>
            <kbd className="rounded border border-pcc-line px-1 text-[10px] text-pcc-muted dark:border-pcc-dark-line dark:text-pcc-dark-muted">
              ⌘K
            </kbd>
          </button>
        )}
        {onToggleDisclosureMode && (
          <button
            type="button"
            data-testid="toggle-disclosure-mode-btn"
            onClick={onToggleDisclosureMode}
            aria-pressed={disclosureMode === 'deep'}
            title="Switch between Calm Studio and Deep Exploration presentation"
            className={`hidden md:inline-flex min-h-11 items-center rounded-md border px-2.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus ${
              disclosureMode === 'deep'
                ? 'border-indigo-500/50 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                : 'border-pcc-line bg-pcc-canvas text-pcc-muted hover:text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-canvas dark:text-pcc-dark-muted'
            }`}
          >
            {disclosureMode === 'deep' ? 'Deep Mode' : 'Calm Mode'}
          </button>
        )}
        {onNewProject && <button type="button" onClick={onNewProject} className="hidden min-h-11 items-center rounded-md bg-pcc-action px-3 text-xs font-semibold text-white hover:bg-pcc-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus sm:inline-flex">+ New</button>}
        {onOpenImport && <button type="button" disabled={importDisabled} onClick={onOpenImport} className="hidden min-h-11 items-center rounded-md px-2.5 text-xs font-medium hover:bg-pcc-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus disabled:opacity-45 sm:inline-flex dark:hover:bg-pcc-dark-canvas">Import</button>}
        <button type="button" onClick={onShowInfo} className="hidden min-h-11 items-center rounded-md px-2.5 text-xs font-medium hover:bg-pcc-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus sm:inline-flex dark:hover:bg-pcc-dark-canvas">About</button>
        {onLoadSampleProject && (
          <details className="relative hidden sm:block">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-md px-2.5 text-xs text-pcc-muted hover:bg-pcc-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-muted dark:hover:bg-pcc-dark-canvas">Sample data</summary>
            <div className="absolute right-0 top-full z-20 mt-1 w-56 rounded-md border border-pcc-line bg-pcc-surface p-2 shadow-lg dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
              <button type="button" onClick={() => { if (window.confirm('Replace the current workspace with the sample story plan?')) onLoadSampleProject(); }} className="min-h-11 w-full rounded px-2 text-left text-xs font-medium text-pcc-ink hover:bg-pcc-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-canvas">Reset Sample Plan…</button>
            </div>
          </details>
        )}

        <button
          type="button"
          onClick={toggleDarkMode}
          className="inline-flex min-h-9 sm:min-h-11 items-center rounded-md border border-pcc-line px-2 sm:px-2.5 text-xs font-medium hover:bg-pcc-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-line dark:hover:bg-pcc-dark-canvas"
          title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-pressed={isDarkMode}
        >
          <span className="sm:hidden">{isDarkMode ? 'Light' : 'Dark'}</span>
          <span className="hidden sm:inline">{isDarkMode ? 'Light Theme' : 'Dark Theme'}</span>
        </button>
        </div>
      </div>
    </header>
  );
};

export default Header;
