/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import type { CreativeProject } from '../shared/types';
import type { SavePresentation } from '../lib/workspace/savePresentation';
import type { ProviderStatusPillSummary } from '../lib/controller/useProviderHubStatus';
import type { WorkspaceDisclosureMode, WorkspaceResumeBreadcrumb } from '../lib/workspacePreference';
import { ATELIER_BTN_PRIMARY, ATELIER_BTN_QUIET, ATELIER_BTN_SECONDARY, ATELIER_SELECT } from './ui/AtelierPrimitives';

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

const SAVE_META: Record<SavePresentation, { label: string; glyph: string; toneClass: string }> = {
  'draft-unsaved': {
    label: 'Draft not saved',
    glyph: '◐',
    toneClass: 'text-pcc-stale-ink dark:text-pcc-dark-stale-ink',
  },
  'project-unsaved': {
    label: 'Changes not saved',
    glyph: '◐',
    toneClass: 'text-pcc-stale-ink dark:text-pcc-dark-stale-ink',
  },
  saving: {
    label: 'Saving…',
    glyph: '◌',
    toneClass: 'text-pcc-action dark:text-pcc-dark-action',
  },
  saved: {
    label: 'Saved',
    glyph: '●',
    toneClass: 'text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink',
  },
  conflict: {
    label: 'Storage conflict',
    glyph: '◆',
    toneClass: 'text-pcc-danger-ink dark:text-pcc-dark-danger-ink',
  },
  failed: {
    label: 'Save failed',
    glyph: '◆',
    toneClass: 'text-pcc-danger-ink dark:text-pcc-dark-danger-ink',
  },
  restoring: {
    label: 'Restoring…',
    glyph: '◌',
    toneClass: 'text-pcc-action dark:text-pcc-dark-action',
  },
};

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement | null>(null);

  const projectOptions = projects.some((item) => item.id === project?.id)
    ? projects
    : project
      ? [...projects, project]
      : projects;

  const saveMeta = SAVE_META[savePresentation];

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileMenuOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      if (
        mobileMenuRef.current &&
        event.target instanceof Node &&
        !mobileMenuRef.current.contains(event.target)
      ) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [mobileMenuOpen]);

  const providerGlyph =
    providerStatusPill?.state === 'ready'
      ? '●'
      : providerStatusPill?.state === 'needs-attention'
        ? '◐'
        : providerStatusPill?.state === 'offline'
          ? '◆'
          : '○';

  const providerTone =
    providerStatusPill?.state === 'ready'
      ? 'text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink'
      : providerStatusPill?.state === 'needs-attention'
        ? 'text-pcc-stale-ink dark:text-pcc-dark-stale-ink'
        : providerStatusPill?.state === 'offline'
          ? 'text-pcc-danger-ink dark:text-pcc-dark-danger-ink'
          : 'text-pcc-muted dark:text-pcc-dark-muted';

  return (
    <header className="relative z-40 flex-shrink-0 border-b border-pcc-line bg-pcc-surface px-3 py-1.5 text-pcc-ink transition-colors duration-150 dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink sm:px-5 sm:py-2">
      <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between gap-1.5 sm:gap-3">
        {/* Zone 1: Brand + Active Project Selector + Quiet Typographic Save State */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-3">
          <a
            href="#workspace"
            className="font-display text-sm font-bold tracking-tight whitespace-nowrap shrink-0 text-pcc-ink dark:text-pcc-dark-ink rounded px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus"
          >
            PCC
          </a>
          {project && (
            <label className="flex min-w-0 flex-1 items-center gap-2 border-l border-pcc-line pl-1.5 text-xs dark:border-pcc-dark-line sm:pl-3">
              <span className="sr-only">Current project</span>
              <select
                aria-label="Current project"
                value={project.id}
                onChange={(event) => onSwitchProject?.(event.target.value)}
                className={`${ATELIER_SELECT} min-h-9 sm:min-h-10 w-full min-w-0 max-w-[10.5rem] truncate sm:max-w-[12.5rem] xl:max-w-60`}
              >
                {projectOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <span
                className="hidden sm:inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-pcc-muted dark:text-pcc-dark-muted pcc-tabular"
                role="status"
                aria-live="polite"
                data-save-presentation={savePresentation}
              >
                <span aria-hidden="true" className={saveMeta.toneClass}>
                  {saveMeta.glyph}
                </span>
                <span>
                  {saveMeta.label} · r{project.revision}
                </span>
              </span>
            </label>
          )}
        </div>

        {/* Zone 2 & 3: Compact Desktop Actions + Accessible Mobile/Tablet Overflow Menu */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {providerStatusPill && onOpenAiSettings && (
            <button
              type="button"
              onClick={onOpenAiSettings}
              aria-haspopup="dialog"
              title={providerStatusPill.detail}
              aria-label={`AI provider: ${providerStatusPill.providerLabel}, ${providerStatusPill.modelLabel}. Open AI settings.`}
              data-provider-status={providerStatusPill.state}
              className="inline-flex min-h-9 sm:min-h-10 max-w-[6.75rem] sm:max-w-[11rem] xl:max-w-[14rem] items-center gap-1.5 rounded-md border border-pcc-control bg-pcc-canvas px-2 sm:px-2.5 text-xs font-medium text-pcc-ink transition-colors hover:bg-pcc-mat whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-control dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat dark:focus-visible:ring-pcc-dark-focus"
            >
              <span aria-hidden="true" className={`shrink-0 text-[11px] ${providerTone}`}>
                {providerGlyph}
              </span>
              <span className="truncate">
                {providerStatusPill.providerLabel}
                <span className="hidden text-pcc-muted dark:text-pcc-dark-muted xl:inline">
                  {' '}
                  · {providerStatusPill.modelLabel}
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
              className="hidden min-h-10 max-w-[13.5rem] items-center gap-1.5 rounded-md border border-pcc-evidence-ink/40 bg-pcc-evidence px-2.5 text-xs font-semibold text-pcc-evidence-ink transition-colors hover:opacity-90 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus xl:inline-flex dark:border-pcc-dark-evidence-ink/40 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink"
            >
              <span aria-hidden="true">↩</span>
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
              className="hidden lg:inline-flex min-h-10 items-center gap-1.5 rounded-md border border-pcc-control bg-pcc-canvas px-2.5 text-xs font-medium text-pcc-ink transition-colors hover:bg-pcc-mat whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-control dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat"
            >
              <span>Command</span>
              <kbd className="rounded border border-pcc-line bg-pcc-surface px-1 font-mono text-[10px] text-pcc-muted dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-muted">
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
              title="Switch between Calm Mode and Deep Exploration disclosure"
              className={`hidden xl:inline-flex min-h-10 items-center rounded-md border px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus ${
                disclosureMode === 'deep'
                  ? 'border-pcc-action bg-pcc-surface text-pcc-action dark:border-pcc-dark-action dark:bg-pcc-dark-surface dark:text-pcc-dark-action'
                  : 'border-pcc-control bg-pcc-canvas text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-canvas dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat'
              }`}
            >
              {disclosureMode === 'deep' ? 'Deep Mode' : 'Calm Mode'}
            </button>
          )}

          {onNewProject && (
            <button
              type="button"
              onClick={onNewProject}
              className={`${ATELIER_BTN_PRIMARY} max-lg:hidden min-h-10`}
            >
              + New
            </button>
          )}

          {onOpenImport && (
            <button
              type="button"
              disabled={importDisabled}
              onClick={onOpenImport}
              className={`${ATELIER_BTN_QUIET} max-xl:hidden min-h-10`}
            >
              Import
            </button>
          )}

          <button
            type="button"
            onClick={onShowInfo}
            className={`${ATELIER_BTN_QUIET} max-xl:hidden min-h-10`}
          >
            About
          </button>

          {onLoadSampleProject && (
            <details className="relative hidden xl:block">
              <summary className="inline-flex min-h-10 cursor-pointer list-none items-center rounded-md px-2.5 text-xs font-medium text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink">
                Sample data
              </summary>
              <div className="absolute right-0 top-full z-30 mt-1 w-60 rounded-lg border border-pcc-line bg-pcc-surface p-2 shadow-lg dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Replace the current workspace with the sample story plan?')) {
                      onLoadSampleProject();
                    }
                  }}
                  className="min-h-10 w-full rounded-md px-2.5 text-left text-xs font-medium text-pcc-ink hover:bg-pcc-mat focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat"
                >
                  Reset Sample Plan…
                </button>
              </div>
            </details>
          )}

          <button
            type="button"
            onClick={toggleDarkMode}
            data-testid="toggle-theme-btn"
            className={`${ATELIER_BTN_SECONDARY} min-h-9 sm:min-h-10 px-2 sm:px-2.5 text-xs`}
            title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={isDarkMode}
          >
            <span className="sm:hidden">{isDarkMode ? 'Light' : 'Dark'}</span>
            <span className="hidden sm:inline">{isDarkMode ? 'Light Theme' : 'Dark Theme'}</span>
          </button>

          {/* Compact / Mobile Overflow Menu so NO header tool disappears at 390px or 200% zoom */}
          <div ref={mobileMenuRef} className="relative xl:hidden">
            <button
              ref={mobileMenuButtonRef}
              type="button"
              data-testid="header-mobile-menu-btn"
              aria-expanded={mobileMenuOpen}
              aria-haspopup="menu"
              aria-label="Open workspace utilities menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className={`${ATELIER_BTN_SECONDARY} min-h-9 sm:min-h-10 px-2.5 text-xs`}
            >
              <span>Menu</span>
            </button>

            {mobileMenuOpen && (
              <div
                role="menu"
                aria-label="Workspace utilities"
                data-testid="header-mobile-menu-panel"
                className="absolute right-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-pcc-line bg-pcc-surface p-2 text-xs shadow-xl dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
              >
                {project && (
                  <div className="mb-1.5 border-b border-pcc-line px-2 pb-1.5 text-[11px] text-pcc-muted dark:border-pcc-dark-line dark:text-pcc-dark-muted pcc-tabular">
                    <span aria-hidden="true" className={`mr-1 ${saveMeta.toneClass}`}>
                      {saveMeta.glyph}
                    </span>
                    {saveMeta.label} · r{project.revision}
                  </div>
                )}

                {resumeBreadcrumb && onResumeWork && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onResumeWork();
                    }}
                    className="flex min-h-10 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left font-semibold text-pcc-evidence-ink hover:bg-pcc-mat dark:text-pcc-dark-evidence-ink dark:hover:bg-pcc-dark-mat"
                  >
                    <span className="truncate">Resume: {resumeBreadcrumb.label}</span>
                    <span aria-hidden="true">↩</span>
                  </button>
                )}

                {onOpenCommandPalette && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenCommandPalette();
                    }}
                    className="flex min-h-10 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left font-medium text-pcc-ink hover:bg-pcc-mat dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat"
                  >
                    <span>Command Palette</span>
                    <kbd className="rounded border border-pcc-line px-1 font-mono text-[10px] text-pcc-muted dark:border-pcc-dark-line">
                      ⌘K
                    </kbd>
                  </button>
                )}

                {onToggleDisclosureMode && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onToggleDisclosureMode();
                    }}
                    className="flex min-h-10 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left font-medium text-pcc-ink hover:bg-pcc-mat dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat"
                  >
                    <span>Disclosure Mode</span>
                    <span className="font-semibold text-pcc-action dark:text-pcc-dark-action">
                      {disclosureMode === 'deep' ? 'Deep' : 'Calm'}
                    </span>
                  </button>
                )}

                {onNewProject && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onNewProject();
                    }}
                    className="flex min-h-10 w-full items-center gap-2 rounded-md px-2.5 text-left font-semibold text-pcc-action hover:bg-pcc-mat dark:text-pcc-dark-action dark:hover:bg-pcc-dark-mat"
                  >
                    + New Project
                  </button>
                )}

                {onOpenImport && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={importDisabled}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenImport();
                    }}
                    className="flex min-h-10 w-full items-center gap-2 rounded-md px-2.5 text-left font-medium text-pcc-ink hover:bg-pcc-mat disabled:opacity-45 dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat"
                  >
                    Import Story…
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onShowInfo();
                  }}
                  className="flex min-h-10 w-full items-center gap-2 rounded-md px-2.5 text-left font-medium text-pcc-ink hover:bg-pcc-mat dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat"
                >
                  About Workspace
                </button>

                {onLoadSampleProject && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      if (window.confirm('Replace the current workspace with the sample story plan?')) {
                        onLoadSampleProject();
                      }
                    }}
                    className="flex min-h-10 w-full items-center gap-2 rounded-md px-2.5 text-left font-medium text-pcc-muted hover:bg-pcc-mat hover:text-pcc-ink dark:text-pcc-dark-muted dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink"
                  >
                    Reset Sample Plan…
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
